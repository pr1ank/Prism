// Bundle the two pure-JS export libraries so downstream installations use the
// exact patched transitive code exercised by our tests. Preserve license text.
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
const resolveRequire = createRequire(import.meta.url);
const result = await build({
  entryPoints: ['src/vendor/pptxgenjs.ts', 'src/vendor/svg.ts'],
  outdir: 'dist/vendor',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  legalComments: 'linked',
  metafile: true,
  plugins: [
    {
      name: 'static-css-tree-data',
      setup(builder) {
        // The CJS distribution uses static JSON requires that esbuild can inline.
        builder.onResolve({ filter: /^(?:css-tree|csso)(?:\/.*)?$/ }, (args) => ({
          path: resolveRequire.resolve(args.path, { paths: [args.resolveDir] }),
        }));
      },
    },
  ],
  banner: {
    js: "import { createRequire as prismCreateRequire } from 'node:module'; const require = prismCreateRequire(import.meta.url);",
  },
});
const packages = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  if (!input.includes('node_modules/')) continue;
  let directory = path.dirname(path.resolve(input));
  while (directory !== path.dirname(directory)) {
    try {
      const metadata = JSON.parse(await fs.readFile(path.join(directory, 'package.json'), 'utf8'));
      if (metadata.name) {
        packages.add(directory);
        break;
      }
      directory = path.dirname(directory);
    } catch {
      directory = path.dirname(directory);
    }
  }
}
const notices = ['PRISM bundled library notices\n'];
for (const directory of [...packages].sort()) {
  const metadata = JSON.parse(await fs.readFile(path.join(directory, 'package.json'), 'utf8'));
  notices.push(`\n${metadata.name} ${metadata.version} (${metadata.license ?? 'see license'})\n`);
  for (const entry of await fs.readdir(directory)) {
    if (/^(?:licen[cs]e|copying)(?:\.|$)/i.test(entry)) {
      try {
        notices.push(await fs.readFile(path.join(directory, entry), 'utf8'));
      } catch {
        /* Non-file license entry. */
      }
    }
  }
}
await fs.writeFile('dist/vendor/THIRD_PARTY_NOTICES.txt', notices.join('\n'));
