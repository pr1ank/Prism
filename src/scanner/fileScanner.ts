import fs from 'node:fs/promises';
import path from 'node:path';
import fg from 'fast-glob';
import ignore from 'ignore';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { hash, sanitize, sensitivePath, within } from '../utils/security.js';
import { languageFor } from './languageDetector.js';
import type { Config, ScanResult } from '../types.js';
const exec = promisify(execFile);
const deniedDirs = [
  'node_modules',
  '.git',
  'dist',
  'build',
  'target',
  '.venv',
  'venv',
  '__pycache__',
  '.next',
  '.nuxt',
  'coverage',
  'vendor',
  '.tools',
  '.idea',
  '.vscode',
];
const textNames =
  /^(?:package\.json|requirements[^/]*\.txt|pyproject\.toml|Cargo\.toml|go\.mod|pom\.xml|build\.gradle(?:\.kts)?|Dockerfile[^/]*|(?:docker-)?compose[^/]*\.ya?ml|README[^/]*|tsconfig[^/]*\.json|CMakeLists\.txt|Makefile|prisma\.schema)$/i;
const textExtensions =
  /\.(?:[cm]?[jt]sx?|py|java|go|rs|c|cpp|cc|h|hpp|cs|vue|svelte|html|css|scss|sql|prisma|graphql|gql|yaml|yml|toml|gradle|kt|md|json|properties)$/i;
export async function scanRepository(
  rootInput: string,
  config: Config,
  signal?: AbortSignal,
): Promise<ScanResult> {
  const root = await fs.realpath(path.resolve(rootInput));
  if (!(await fs.stat(root)).isDirectory()) throw new Error('Repository path must be a directory.');
  const exclusions = [
    ...deniedDirs.map((d) => `**/${d}/**`),
    '**/.prism*/**',
    '**/prism-output*/**',
    '**/*.backup-*/**',
    ...config.exclude,
  ];
  const output = path.resolve(config.output);
  if (within(root, output) && output !== root)
    exclusions.push(`${path.relative(root, output).split(path.sep).join('/')}/**`);
  // Nested ignore files are scoped to their own directories, including non-Git projects.
  const ignoreFiles = await fg(['**/.gitignore', '**/.prismignore'], {
    cwd: root,
    dot: true,
    followSymbolicLinks: false,
    ignore: exclusions,
  });
  const matchers: { base: string; matcher: ReturnType<typeof ignore> }[] = [];
  for (const file of ignoreFiles.sort((a, b) => a.split('/').length - b.split('/').length)) {
    const base = path.posix.dirname(file) === '.' ? '' : path.posix.dirname(file) + '/';
    if (
      matchers.some((m) => file.startsWith(m.base) && m.matcher.ignores(file.slice(m.base.length)))
    )
      continue;
    const absolute = path.join(root, file);
    if (!within(root, await fs.realpath(absolute)) || (await fs.lstat(absolute)).isSymbolicLink())
      continue;
    if ((await fs.stat(absolute)).size <= 128_000)
      matchers.push({ base, matcher: ignore().add(await fs.readFile(absolute, 'utf8')) });
  }
  const skipped: Record<string, number> = {};
  const skip = (why: string) => {
    skipped[why] = (skipped[why] ?? 0) + 1;
  };
  const result: ScanResult = {
    name: sanitize(path.basename(root)).slice(0, 70),
    root,
    files: [],
    assets: [],
    skipped,
    warnings: [],
    languages: {},
    tree: '',
    git: {},
  };
  let bytes = 0;
  // Stream traversal instead of collecting every path in a large repository.
  for await (const entry of fg.stream('**/*', {
    cwd: root,
    dot: true,
    onlyFiles: true,
    followSymbolicLinks: false,
    ignore: exclusions,
  })) {
    signal?.throwIfAborted();
    const file = String(entry).replaceAll('\\', '/');
    if (sensitivePath(file)) {
      skip('sensitive');
      continue;
    }
    if (
      matchers.some((m) => file.startsWith(m.base) && m.matcher.ignores(file.slice(m.base.length)))
    ) {
      skip('ignored');
      continue;
    }
    const absolute = path.join(root, file);
    try {
      const stat = await fs.lstat(absolute);
      if (!stat.isFile() || stat.isSymbolicLink() || !within(root, await fs.realpath(absolute))) {
        skip('symlink');
        continue;
      }
      if (
        /\.(png|jpe?g|webp)$/i.test(file) &&
        /(?:screenshot|screens|demo|preview)/i.test(file) &&
        stat.size <= 8_000_000
      ) {
        if (result.assets.length < 12) result.assets.push(file);
        continue;
      }
      if (!textNames.test(path.basename(file)) && !textExtensions.test(file)) {
        skip('unsupported');
        continue;
      }
      if (stat.size > config.maxFileBytes) {
        skip('file-size');
        continue;
      }
      if (result.files.length >= config.maxFiles || bytes + stat.size > config.maxTotalBytes) {
        skip('budget');
        continue;
      }
      const buffer = await fs.readFile(absolute);
      if (buffer.length > config.maxFileBytes || bytes + buffer.length > config.maxTotalBytes) {
        skip('file-size');
        continue;
      }
      if (buffer.includes(0)) {
        skip('binary');
        continue;
      }
      const content = sanitize(buffer.toString('utf8'));
      const language = languageFor(file);
      result.files.push({
        path: sanitize(file),
        content,
        hash: hash(content),
        bytes: buffer.length,
        language,
      });
      bytes += buffer.length;
      result.languages[language] = (result.languages[language] ?? 0) + 1;
    } catch {
      skip('unreadable');
    }
  }
  result.files.sort((a, b) => a.path.localeCompare(b.path));
  result.tree = result.files
    .slice(0, 300)
    .map((f) => `${'  '.repeat(Math.min(5, f.path.split('/').length - 1))}${f.path}`)
    .join('\n');
  if (result.files.length > 300) result.tree += '\n[tree limited to 300 files]';
  for (const [key, args] of [
    ['branch', ['rev-parse', '--abbrev-ref', 'HEAD']],
    ['commit', ['rev-parse', '--short', 'HEAD']],
  ] as const) {
    try {
      result.git[key] = sanitize(
        (
          await exec('git', ['-C', root, ...args], { timeout: 4000, windowsHide: true })
        ).stdout.trim(),
      );
    } catch {
      /* Git is optional. */
    }
  }
  if (!result.files.length) throw new Error('No supported, readable files found after exclusions.');
  if (skipped['budget'])
    result.warnings.push(
      'Scan budget reached. Results describe only the included files. Increase maxFiles or maxTotalBytes to expand coverage.',
    );
  if (skipped['file-size'])
    result.warnings.push(`${skipped['file-size']} files exceeded the per-file limit.`);
  return result;
}
