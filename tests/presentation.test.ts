import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  configSchema,
  modes,
  themes,
  type RepositoryAnalysis,
  type Narrative,
  type Slide,
} from '../src/types.js';
import { scanRepository } from '../src/scanner/fileScanner.js';
import { analyzeRepository } from '../src/intelligence/repositoryAnalyzer.js';
import { staticNarrative, claim } from '../src/intelligence/productAnalyzer.js';
import { planSlides } from '../src/presentation/slidePlanner.js';
import { themeRegistry } from '../src/presentation/themes/index.js';
import { generatePresentation } from '../src/presentation/slideGenerator.js';
import { exportPdf, findLibreOffice } from '../src/presentation/pdfExporter.js';
import { validatePptx, validatePdf } from '../src/utils/validation.js';
import { diagramSources, generateDiagrams } from '../src/presentation/diagramGenerator.js';
let directory: string;
let repo: RepositoryAnalysis;
let narrative: Narrative;
beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'prism-deck-'));
  repo = analyzeRepository(await scanRepository('examples/taskboard', configSchema.parse({})));
  narrative = staticNarrative(repo);
});
afterAll(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});
describe('presentation design', () => {
  it('labels offline relationships accurately and shows the product summary on the cover', async () => {
    const slides = planSlides(repo, narrative, 'overview', [], true);
    expect(slides[0]?.subtitle).toContain('Static analysis');
    expect(slides.find((slide) => slide.layout === 'workflow')?.title).toBe(
      'Source relationships and declared routes',
    );
    const file = path.join(directory, 'offline.pptx');
    await generatePresentation(slides, repo, themeRegistry.dark, {}, file);
    const zip = await JSZip.loadAsync(await fs.readFile(file));
    const xml = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(xml).toContain(narrative.summary.description);
  });
  it.each(modes)('plans %s with traceable claims and varied layouts', (mode) => {
    const slides = planSlides(repo, narrative, mode);
    expect(slides[0]?.layout).toBe('title');
    expect(slides.at(-1)?.layout).toBe('closing');
    expect(new Set(slides.map((s) => s.layout)).size).toBeGreaterThanOrEqual(5);
    expect(slides.every((s) => s.claims.length <= (s.layout === 'stack' ? 6 : 4))).toBe(true);
    const ids = new Set(repo.evidence.map((e) => e.id));
    expect(
      slides
        .flatMap((s) => s.claims)
        .flatMap((c) => c.evidence)
        .every((id) => ids.has(id)),
    ).toBe(true);
  });
  it('generates diagrams using declared relationships only', () => {
    const sources = diagramSources(repo);
    expect(sources.architecture).toContain('-->|imports|');
    expect(sources.workflow).toContain('GET /api/tasks');
    expect(sources.workflow).not.toContain('Payment');
  });
  it('renders Office-compatible SVG labels with explicit styles', async () => {
    const result = await generateDiagrams(
      repo,
      path.join(directory, 'diagrams'),
      themeRegistry.dark,
    );
    const svg = await fs.readFile(result.paths.architecture!, 'utf8');
    expect(svg).not.toContain('<foreignObject');
    expect(svg).not.toContain('<style>');
    expect(svg).toContain('fill=');
    if (!result.warnings.length) expect(svg).toContain('src/server.ts');
  });
  it.each(themes)('writes editable %s PowerPoint with evidence notes', async (theme) => {
    const slides = planSlides(repo, narrative, 'overview');
    const file = path.join(directory, `${theme}.pptx`);
    await generatePresentation(slides, repo, themeRegistry[theme], {}, file);
    await validatePptx(file, slides.length);
    const zip = await JSZip.loadAsync(await fs.readFile(file));
    const xml = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(xml).toContain('taskboard');
    const notes = await zip.file('ppt/notesSlides/notesSlide3.xml')!.async('string');
    expect(notes).toContain('VERIFIED: Tasks API');
    expect(notes).toContain('src/server.ts');
  });
  it('handles maximum copy across every text layout', async () => {
    const layouts: Slide['layout'][] = [
      'split',
      'cards',
      'stack',
      'timeline',
      'comparison',
      'closing',
    ];
    const slides = layouts.map((layout) => ({
      title: 'A deliberately long but bounded presentation headline for this test',
      layout,
      claims: Array.from({ length: 4 }, () =>
        claim(
          'A long feature heading that needs careful layout and clear typography',
          'An explanatory sentence with repository context and carefully stated limitations. '.repeat(
            4,
          ),
          [],
          'suggested',
        ),
      ),
    }));
    const file = path.join(directory, 'long.pptx');
    await generatePresentation(slides, repo, themeRegistry.dark, {}, file);
    await validatePptx(file, slides.length);
  });
  it('converts the canonical PPTX to a matching PDF when LibreOffice is available', async (context) => {
    if (!(await findLibreOffice())) {
      context.skip();
      return;
    }
    const slides = planSlides(repo, narrative, 'overview');
    const pptx = path.join(directory, 'pdf-source.pptx');
    await generatePresentation(slides, repo, themeRegistry.dark, {}, pptx);
    const result = await exportPdf(pptx, directory);
    expect(result.warning).toBeUndefined();
    await validatePdf(result.file!, slides.length);
  });
});
