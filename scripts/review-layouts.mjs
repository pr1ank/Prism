// Developer-only visual stress fixture. All text is synthetic layout-test copy.
import fs from 'node:fs/promises';
import path from 'node:path';
import { generatePresentation } from '../dist/presentation/slideGenerator.js';
import { exportPdf } from '../dist/presentation/pdfExporter.js';
import { themeRegistry } from '../dist/presentation/themes/index.js';
const output = path.resolve('tmp/layout-review');
await fs.mkdir(output, { recursive: true });
const c = {
  title: 'A long feature heading that tests wrapping and readable typography',
  description:
    'This synthetic layout fixture uses a long explanation to check text fitting, consistent spacing and clear presentation at the maximum supported content length. It does not describe product functionality or business outcomes.',
  status: 'suggested',
  confidence: 0,
  evidence: [],
};
const slides = ['split', 'cards', 'stack', 'timeline', 'comparison', 'closing'].map((layout) => ({
  title: 'A long slide headline for checking the supported layout boundaries',
  layout,
  claims: Array.from({ length: 4 }, () => c),
}));
const repo = { name: 'Layout review', evidence: [] };
await generatePresentation(
  slides,
  repo,
  themeRegistry.dark,
  {},
  path.join(output, 'presentation.pptx'),
);
const result = await exportPdf(path.join(output, 'presentation.pptx'), output);
if (!result.file) throw new Error(result.warning);
console.log(output);
