import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { optimize } from '../vendor/svg.js';
import type { RepositoryAnalysis } from '../types.js';
import type { Theme } from './themes/index.js';
const exec = promisify(execFile);
const require = createRequire(import.meta.url);
const label = (s: string) => s.replace(/[^\w .:/-]/g, ' ').slice(-55);
export function diagramSources(
  repo: RepositoryAnalysis,
): Record<'architecture' | 'workflow', string> {
  const nodes = new Map<string, string>();
  const lines = ['flowchart LR'];
  for (const edge of repo.edges.slice(0, 8)) {
    for (const file of [edge.from, edge.to])
      if (!nodes.has(file)) nodes.set(file, `n${nodes.size}`);
    lines.push(
      `  ${nodes.get(edge.from)}["${label(edge.from)}"] -->|imports| ${nodes.get(edge.to)}["${label(edge.to)}"]`,
    );
  }
  if (!nodes.size)
    for (const [index, t] of repo.technologies.slice(0, 6).entries())
      lines.push(`  n${index}["${label(t.name)}: ${label(t.category)}"]`);
  if (lines.length === 1) lines.push('  n0["No component relationships established"]');
  const routes = repo.observations.filter((o) => o.kind === 'route').slice(0, 4);
  // Branches show route choices, never invent a sequential user journey.
  const workflow = ['flowchart LR', '  r["Declared API surface"]'];
  for (const [index, route] of routes.entries())
    workflow.push(`  r --- n${index}["${label(route.name)}"]`);
  if (!routes.length) workflow.push('  r --- n0["No supported routes found"]');
  return { architecture: lines.join('\n'), workflow: workflow.join('\n') };
}
export async function generateDiagrams(
  repo: RepositoryAnalysis,
  directory: string,
  theme: Theme,
  signal?: AbortSignal,
): Promise<{ paths: Record<string, string>; warnings: string[] }> {
  await fs.mkdir(directory, { recursive: true });
  const paths: Record<string, string> = {};
  const warnings: string[] = [];
  const config = path.join(directory, 'mermaid-config.json');
  await fs.writeFile(
    config,
    JSON.stringify({
      securityLevel: 'strict',
      theme: 'base',
      look: 'classic',
      htmlLabels: false,
      themeVariables: {
        fontFamily: theme.font,
        fontSize: '20px',
        primaryColor: `#${theme.surface}`,
        primaryTextColor: `#${theme.foreground}`,
        primaryBorderColor: `#${theme.accent}`,
        lineColor: `#${theme.secondary}`,
        secondaryColor: `#${theme.surface}`,
        tertiaryColor: `#${theme.background}`,
        edgeLabelBackground: `#${theme.background}`,
      },
      flowchart: {
        htmlLabels: false,
        curve: 'linear',
        nodeSpacing: 35,
        rankSpacing: 65,
        wrappingWidth: 260,
      },
    }),
  );
  const puppeteer = path.join(directory, 'puppeteer-config.json');
  await fs.writeFile(
    puppeteer,
    JSON.stringify({
      ...(process.env.PUPPETEER_EXECUTABLE_PATH
        ? { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH }
        : {}),
      headless: true,
    }),
  );
  const cli = path.join(path.dirname(require.resolve('@mermaid-js/mermaid-cli')), 'cli.js');
  for (const [name, source] of Object.entries(diagramSources(repo))) {
    signal?.throwIfAborted();
    const mmd = path.join(directory, `${name}.mmd`);
    const svg = path.join(directory, `${name}.svg`);
    await fs.writeFile(mmd, source);
    try {
      await exec(
        process.execPath,
        [
          cli,
          '-i',
          mmd,
          '-o',
          svg,
          '-c',
          config,
          '-p',
          puppeteer,
          '-b',
          `#${theme.background}`,
          '--size',
          '1600',
          '--no-font-embed',
        ],
        { timeout: 60_000, windowsHide: true, signal, maxBuffer: 500_000 },
      );
    } catch (error) {
      signal?.throwIfAborted();
      warnings.push(
        `Mermaid rendering unavailable for ${name}. A labeled SVG component list was used. Install Chromium with npx puppeteer browsers install chrome, or set PUPPETEER_EXECUTABLE_PATH.`,
      );
      const labels =
        name === 'architecture'
          ? repo.technologies.slice(0, 6).map((t) => `${t.name} / ${t.category}`)
          : repo.observations
              .filter((o) => o.kind === 'route')
              .slice(0, 5)
              .map((o) => o.name);
      const safe = (s: string) =>
        s
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')
          .replaceAll('"', '&quot;');
      await fs.writeFile(
        svg,
        `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="500"><rect width="1200" height="500" fill="#${theme.background}"/><text x="40" y="45" fill="#${theme.muted}" font-family="Arial" font-size="20">Component inventory (diagram renderer unavailable)</text>${(labels.length ? labels : ['No relationships established']).map((l, i) => `<text x="40" y="${105 + i * 62}" fill="#${theme.foreground}" font-family="Arial" font-size="28">${safe(l)}</text>`).join('')}</svg>`,
      );
    }
    const raw = await fs.readFile(svg, 'utf8');
    if (raw.includes('<foreignObject'))
      throw new Error('Mermaid emitted HTML labels that cannot be embedded reliably.');
    // Office/LibreOffice SVG importers do not consistently apply CSS selectors.
    // Materialize styles into SVG attributes, preserving actual vector text.
    const normalized = optimize(raw, {
      plugins: [
        { name: 'inlineStyles', params: { onlyMatchedOnce: false } },
        'convertStyleToAttrs',
        'removeStyleElement',
      ],
    }).data;
    await fs.writeFile(svg, normalized);
    await sharp(svg, { density: 160 })
      .resize({ width: 2000, withoutEnlargement: true })
      .png()
      .toFile(path.join(directory, `${name}.png`));
    paths[name] = svg;
  }
  // A local executable path is an operational setting, not part of the delivered evidence.
  await fs.rm(puppeteer, { force: true });
  return { paths, warnings };
}
