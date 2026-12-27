import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanRepository } from '../src/scanner/fileScanner.js';
import { configSchema } from '../src/types.js';
import { sanitize, sensitivePath, localOllama } from '../src/utils/security.js';
import { analyzeRepository } from '../src/intelligence/repositoryAnalyzer.js';
import { staticNarrative } from '../src/intelligence/productAnalyzer.js';
const temp: string[] = [];
async function fixture(files: Record<string, string>) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'prism-test-'));
  temp.push(dir);
  for (const [file, body] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), body);
  }
  return dir;
}
afterEach(async () => {
  for (const dir of temp.splice(0)) await fs.rm(dir, { recursive: true, force: true });
});
describe('scanner boundaries', () => {
  it('excludes sensitive, generated, ignored, binary, and oversized files', async () => {
    const dir = await fixture({
      'src/app.ts': 'export function greet() {}',
      '.env': 'API_KEY=never-send',
      'keys/private.pem': 'private',
      'credentials.json': 'secret',
      'node_modules/pkg/x.ts': 'no',
      'dist/x.js': 'no',
      '.gitignore': 'ignored/\n*.log\n',
      'ignored/entry.ts': 'no',
      'src/.gitignore': 'hidden.ts\n',
      'src/hidden.ts': 'no',
      'blob.py': 'a\0b',
      'big.py': 'x'.repeat(1500),
      'app.py': 'def main():\n    pass',
    });
    const scan = await scanRepository(dir, configSchema.parse({ maxFileBytes: 1024 }));
    expect(scan.files.map((f) => f.path)).toEqual(['app.py', 'src/app.ts']);
    expect(scan.languages).toEqual({ Python: 1, TypeScript: 1 });
    expect(scan.skipped.sensitive).toBeGreaterThan(0);
    expect(scan.skipped.binary).toBe(1);
  });
  it('respects root negation and nested ignore scope', async () => {
    const dir = await fixture({
      '.gitignore': '*.ts\n!keep.ts\n',
      'keep.ts': 'export const yes=1',
      'no.ts': 'no',
      'nested/.gitignore': '*.py\n',
      'nested/no.py': 'no',
      'yes.py': 'print(1)',
    });
    expect((await scanRepository(dir, configSchema.parse({}))).files.map((f) => f.path)).toEqual([
      'keep.ts',
      'yes.py',
    ]);
  });
  it('does not follow a directory junction outside the project', async () => {
    const outside = await fixture({ 'outside.ts': 'confidential' });
    const root = await fixture({ 'safe.ts': 'export const a=1' });
    await fs.symlink(
      outside,
      path.join(root, 'linked'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    expect((await scanRepository(root, configSchema.parse({}))).files.map((f) => f.path)).toEqual([
      'safe.ts',
    ]);
  });
  it('honors total file budget and reports partial coverage', async () => {
    const dir = await fixture({ 'a.ts': 'export const a=1', 'b.ts': 'export const b=1' });
    const result = await scanRepository(dir, configSchema.parse({ maxFiles: 1 }));
    expect(result.files).toHaveLength(1);
    expect(result.skipped.budget).toBe(1);
    expect(result.warnings.join(' ')).toContain('budget');
  });
});
describe('privacy', () => {
  it('preserves source line numbers when redacting multiline material', () => {
    const input =
      'before\n-----BEGIN PRIVATE KEY-----\nnot-a-real-key\n-----END PRIVATE KEY-----\nafter';
    const output = sanitize(input);
    expect(output).not.toContain('not-a-real-key');
    expect(output.split('\n').indexOf('after')).toBe(input.split('\n').indexOf('after'));
  });
  it('redacts common inline credentials without exposing values', () => {
    const input =
      'const apiKey = "sensitive-value";\npassword: hunter2\nhttps://alice:pass@example.com\nBearer abc123\nsk-abcdefghijklmnopqrstuvwxyz12345';
    const output = sanitize(input);
    for (const value of [
      'sensitive-value',
      'hunter2',
      'alice:pass',
      'abc123',
      'abcdefghijklmnopqrstuvwxyz',
    ])
      expect(output).not.toContain(value);
  });
  it('denies sensitive paths and remote inference URLs', () => {
    for (const p of [
      '.env.example',
      'foo/.env.local',
      'id_ed25519',
      'secret.json',
      'nested/.npmrc',
      'private-key.pem',
    ])
      expect(sensitivePath(p)).toBe(true);
    expect(localOllama('http://127.0.0.1:11434')).toBe('http://127.0.0.1:11434');
    expect(() => localOllama('https://example.com')).toThrow();
    expect(() => localOllama('http://user:pass@localhost')).toThrow();
  });
});
describe('evidence extraction', () => {
  it('uses root README prose instead of markup, code or nested package descriptions', async () => {
    const dir = await fixture({
      'README.md': [
        '<div align="center" data-description="not a product description">',
        '# Project',
        '**A promotional tagline that is not the product description.**',
        '```sh',
        'echo this is a long command that must not become a product summary',
        '```',
        'Project organizes research notes into searchable collections.',
        '## Features',
        '- Search notes by title and organize them into collections.',
      ].join('\n'),
      'aaa/README.md': 'This nested package is a different product with unrelated functionality.',
      'src/main.ts': 'export function unrelatedHelper() {}',
    });
    const repo = analyzeRepository(await scanRepository(dir, configSchema.parse({})));
    const narrative = staticNarrative(repo);
    expect(narrative.summary.description).toBe(
      'Project organizes research notes into searchable collections.',
    );
    expect(narrative.features).toHaveLength(1);
    expect(narrative.features[0]).toMatchObject({
      status: 'inferred',
      description: 'README describes: Search notes by title and organize them into collections.',
    });
    const evidence = repo.evidence.find((item) => item.id === narrative.summary.evidence[0]);
    expect(evidence).toMatchObject({ path: 'README.md', line: 7, endLine: 7 });
  });
  it('does not promote helper symbols or a nested README into product claims', async () => {
    const dir = await fixture({
      'src/main.ts': 'export function helper() {}',
      'vendor/README.md': 'An unrelated package processes customer payments and billing.',
    });
    const narrative = staticNarrative(
      analyzeRepository(await scanRepository(dir, configSchema.parse({}))),
    );
    expect(narrative.summary.status).toBe('missing');
    expect(narrative.summary.evidence).toEqual([]);
    expect(narrative.features).toEqual([]);
  });
  it('uses AST nodes, ignores commented routes, and resolves local imports', async () => {
    const dir = await fixture({
      'package.json': JSON.stringify({ dependencies: { express: '5', react: '19', pg: '8' } }),
      'src/app.ts': `import { list } from './service.js';\n// app.post('/fake', handler);\nconst message="app.get('/also-fake')";\napp.get('/tasks', list);\nexport class Server {}`,
      'src/service.ts': 'export function list() { return [] }',
    });
    const result = analyzeRepository(await scanRepository(dir, configSchema.parse({})));
    expect(result.observations.filter((o) => o.kind === 'route').map((o) => o.name)).toEqual([
      'GET /tasks',
    ]);
    expect(result.edges[0]).toMatchObject({ from: 'src/app.ts', to: 'src/service.ts' });
    expect(result.technologies.map((t) => t.name)).toEqual(
      expect.arrayContaining(['Express', 'React', 'PostgreSQL']),
    );
    const route = result.observations.find((o) => o.kind === 'route')!;
    expect(result.evidence.find((e) => e.id === route.evidence)).toMatchObject({
      line: 4,
      path: 'src/app.ts',
    });
  });
  it('identifies Python dependencies and API declarations', async () => {
    const result = analyzeRepository(
      await scanRepository('examples/python-api', configSchema.parse({})),
    );
    expect(result.technologies.map((t) => t.name)).toContain('FastAPI');
    expect(result.observations.some((o) => o.name === 'GET /notes')).toBe(true);
  });
  it('does not mistake examples and test fixtures for product capabilities', async () => {
    const dir = await fixture({
      'src/main.ts': 'export function main() {}',
      'examples/payments/server.ts': "app.post('/payments', handler)",
      'tests/package.json': JSON.stringify({ dependencies: { stripe: '1' } }),
    });
    const result = analyzeRepository(await scanRepository(dir, configSchema.parse({})));
    expect(result.files).toBe(3);
    expect(result.observations.filter((o) => o.kind === 'route')).toHaveLength(0);
    expect(result.technologies).toHaveLength(0);
  });
});
