import fs from 'node:fs/promises';
import path from 'node:path';
import fg from 'fast-glob';
import sharp from 'sharp';
import { scanRepository } from './scanner/fileScanner.js';
import { analyzeRepository } from './intelligence/repositoryAnalyzer.js';
import { staticNarrative } from './intelligence/productAnalyzer.js';
import { buildPayload } from './ai/prompts.js';
import { createProvider, reason } from './ai/providerFactory.js';
import { planSlides } from './presentation/slidePlanner.js';
import { generateDiagrams } from './presentation/diagramGenerator.js';
import { generatePresentation } from './presentation/slideGenerator.js';
import { exportPdf } from './presentation/pdfExporter.js';
import { themeRegistry } from './presentation/themes/index.js';
import { validatePdf, validatePptx } from './utils/validation.js';
import { exists, writeJson } from './utils/fileUtils.js';
import { hash, sensitivePath, within } from './utils/security.js';
import { log, step, warn } from './utils/logger.js';
import type { RunOptions } from './types.js';
export interface RunResult {
  output: string;
  pptx?: string;
  pdf?: string;
  inspection: boolean;
  requiresApproval: boolean;
  warnings: string[];
  slideCount: number;
}
export async function runPrism(
  options: RunOptions,
  onConsent?: (file: string, sha: string) => Promise<boolean>,
  onCredentials?: () => Promise<void>,
): Promise<RunResult> {
  const root = await fs.realpath(path.resolve(options.repository));
  const output = path.resolve(options.output);
  if (within(output, root))
    throw new Error('Output must not be the repository root or an ancestor of it.');
  if (await exists(output)) {
    const stat = await fs.lstat(output);
    if (stat.isSymbolicLink() || !stat.isDirectory())
      throw new Error('Output must be a regular directory, not a file or symlink.');
    if ((await fs.readdir(output)).length && !options.force)
      throw new Error(
        'Output already exists. Choose a new --output or use --force to preserve a backup and replace it.',
      );
  }
  await fs.mkdir(path.dirname(output), { recursive: true });
  const actualParent = await fs.realpath(path.dirname(output));
  if (within(path.join(actualParent, path.basename(output)), root))
    throw new Error('Resolved output overlaps the repository root.');
  const lockPath = path.join(actualParent, `.prism-${hash(output).slice(0, 12)}.lock`);
  const lock = await fs.open(lockPath, 'wx').catch(() => {
    throw new Error(
      'Another PRISM run owns this output. If no run is active, remove the adjacent .prism-*.lock file.',
    );
  });
  const stage = await fs.mkdtemp(path.join(actualParent, '.prism-stage-'));
  let committed = false;
  const result: RunResult = {
    output,
    inspection: false,
    requiresApproval: false,
    warnings: [],
    slideCount: 0,
  };
  const publish = async () => {
    let backup: string | undefined;
    if (await exists(output)) {
      if ((await fs.readdir(output)).length) {
        backup = `${output}.backup-${Date.now()}`;
        await fs.rename(output, backup);
        warn(`Previous output preserved at ${backup}`);
      } else await fs.rmdir(output);
    }
    try {
      await fs.rename(stage, output);
      committed = true;
    } catch (error) {
      if (backup) await fs.rename(backup, output);
      throw error;
    }
  };
  try {
    const scan = await step('Scan repository', () => scanRepository(root, options, options.signal));
    log(`Repository: ${root}\n${scan.name}: ${scan.files.length} files scanned`);
    if (options.offline) {
      const message =
        'Offline mode uses README descriptions and static declarations; it does not interpret product behavior. For AI interpretation, omit --offline and select a provider.';
      result.warnings.push(message);
      warn(message);
    }
    const repo = await step('Build evidence and architecture index', async () =>
      analyzeRepository(scan),
    );
    const baseline = staticNarrative(repo);
    const provider = createProvider(options);
    const payload = buildPayload(repo, options, provider.model);
    const analysisDir = path.join(stage, 'analysis');
    await writeJson(path.join(analysisDir, 'repository-summary.json'), repo);
    await writeJson(path.join(analysisDir, 'architecture.json'), {
      technologies: repo.technologies,
      edges: repo.edges,
    });
    await writeJson(path.join(analysisDir, 'ai-payload.json'), payload);
    log(
      `AI context: ${payload.coverage.included}/${payload.coverage.total} evidence records in ${payload.chunks.length} bounded request(s)`,
    );
    if (options.approvedPayload && options.approvedPayload !== payload.sha256)
      throw new Error(
        'Payload hash changed since review. Run --inspect again and approve the new hash.',
      );
    let approved = options.allowCloud || Boolean(options.approvedPayload);
    if (
      !options.offline &&
      !options.inspect &&
      options.provider !== 'ollama' &&
      !approved &&
      onConsent
    )
      approved = await onConsent(path.join(analysisDir, 'ai-payload.json'), payload.sha256);
    if (options.inspect || (!options.offline && options.provider !== 'ollama' && !approved)) {
      result.inspection = true;
      result.requiresApproval = !options.inspect;
      await writeJson(path.join(analysisDir, 'features.json'), baseline.features);
      await publish();
      log(`Review payload: ${path.join(output, 'analysis', 'ai-payload.json')}`);
      log(`Payload SHA-256: ${payload.sha256}`);
      if (result.requiresApproval)
        warn(
          'No data sent. Re-run with --allow-cloud or --approved-payload <hash> after review, using a new output directory.',
        );
      return result;
    }
    if (!options.offline) await onCredentials?.();
    let cacheDir: string | undefined;
    if (options.cache) {
      cacheDir = path.join(root, '.prism-cache');
      if ((await exists(cacheDir)) && (await fs.lstat(cacheDir)).isSymbolicLink())
        throw new Error('Cache directory cannot be a symlink.');
    }
    const narrative = options.offline
      ? baseline
      : await step('Interpret repository evidence', () =>
          reason(payload, provider, baseline, cacheDir, options.signal, (done, total) =>
            log(`AI chunk ${done}/${total} complete`),
          ),
        );
    if (payload.coverage.omitted && !options.offline)
      result.warnings.push(
        `${payload.coverage.omitted} evidence records omitted from AI context. Increase contextChars or maxChunks for broader coverage.`,
      );
    const assets: string[] = [];
    const candidates: { root: string; file: string }[] = scan.assets.map((file) => ({
      root,
      file,
    }));
    if (options.assets) {
      const assetsRoot = await fs.realpath(path.resolve(options.assets));
      for (const file of await fg('**/*.{png,jpg,jpeg,webp}', {
        cwd: assetsRoot,
        onlyFiles: true,
        followSymbolicLinks: false,
      }))
        candidates.push({ root: assetsRoot, file });
    }
    for (const candidate of candidates.slice(0, 12)) {
      const absolute = path.join(candidate.root, candidate.file);
      if (
        sensitivePath(candidate.file) ||
        (await fs.lstat(absolute)).isSymbolicLink() ||
        !within(candidate.root, await fs.realpath(absolute))
      )
        continue;
      if ((await fs.stat(absolute)).size > 8_000_000) continue;
      try {
        const metadata = await sharp(absolute, { limitInputPixels: 40_000_000 }).metadata();
        if (metadata.width! < 320 || metadata.height! < 180) continue;
        assets.push(absolute);
      } catch {
        result.warnings.push(`Skipped unreadable image: ${candidate.file}`);
      }
    }
    const slides = planSlides(repo, narrative, options.mode, assets, options.offline);
    result.slideCount = slides.length;
    await writeJson(path.join(analysisDir, 'features.json'), narrative.features);
    await writeJson(path.join(analysisDir, 'product-analysis.json'), narrative);
    await writeJson(
      path.join(analysisDir, 'slide-content.json'),
      slides.map((s) => ({ ...s, ...(s.image ? { image: path.basename(s.image) } : {}) })),
    );
    const theme = themeRegistry[options.theme];
    const diagrams = await step('Render architecture and workflow diagrams', () =>
      generateDiagrams(repo, path.join(stage, 'diagrams'), theme, options.signal),
    );
    result.warnings.push(...repo.warnings, ...diagrams.warnings);
    options.signal?.throwIfAborted();
    const pptx = path.join(stage, 'presentation.pptx');
    await step('Generate editable PowerPoint', () =>
      generatePresentation(slides, repo, theme, diagrams.paths, pptx),
    );
    await validatePptx(pptx, slides.length);
    result.pptx = path.join(output, 'presentation.pptx');
    if (options.format !== 'pptx') {
      const pdf = await step('Export PDF from PowerPoint', () =>
        exportPdf(pptx, stage, options.signal),
      );
      if (pdf.file) {
        await validatePdf(pdf.file, slides.length);
        result.pdf = path.join(output, 'presentation.pdf');
      }
      if (pdf.warning) result.warnings.push(pdf.warning);
    }
    await writeJson(path.join(analysisDir, 'run.json'), {
      product: 'PRISM',
      version: '1.0.0',
      mode: options.mode,
      theme: options.theme,
      provider: options.offline ? 'static' : provider.name,
      model: options.offline ? null : provider.model,
      slides: slides.length,
      payloadSha256: payload.sha256,
      coverage: payload.coverage,
      pdfGenerated: Boolean(result.pdf),
      warnings: result.warnings,
    });
    options.signal?.throwIfAborted();
    await publish();
    for (const warning of result.warnings) warn(warning);
    return result;
  } finally {
    if (!committed) await fs.rm(stage, { recursive: true, force: true });
    await lock.close();
    await fs.rm(lockPath, { force: true });
  }
}
