import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { configSchema, type RunOptions } from '../src/types.js';
import { runPrism } from '../src/pipeline.js';
import { exportPdf } from '../src/presentation/pdfExporter.js';
const exec = promisify(execFile);
let temp: string;
beforeAll(async () => {
  temp = await fs.mkdtemp(path.join(os.tmpdir(), 'prism-cli-'));
});
afterAll(async () => {
  await fs.rm(temp, { recursive: true, force: true });
});
const options = (output: string): RunOptions => ({
  ...configSchema.parse({ output }),
  repository: 'examples/taskboard',
  offline: true,
  interactive: false,
  allowCloud: false,
  inspect: true,
  force: false,
  cache: false,
});
describe('CLI and output safety', () => {
  it('documents all primary flags and returns a version', async () => {
    const help = await exec(process.execPath, ['dist/cli/index.js', '--help']);
    for (const option of [
      '--mode',
      '--provider',
      '--format',
      '--assets',
      '--no-interactive',
      '--inspect',
    ])
      expect(help.stdout).toContain(option);
    expect((await exec(process.execPath, ['dist/cli/index.js', '--version'])).stdout.trim()).toBe(
      '1.0.0',
    );
  });
  it('rejects invalid options before scanning', async () => {
    await expect(
      exec(process.execPath, ['dist/cli/index.js', '--mode', 'imaginary']),
    ).rejects.toThrow();
  });
  it('writes an inspectable payload with no network calls', async () => {
    const output = path.join(temp, 'inspect');
    const network = vi.spyOn(globalThis, 'fetch');
    const result = await runPrism(options(output));
    expect(result.inspection).toBe(true);
    expect(network).not.toHaveBeenCalled();
    network.mockRestore();
    const payload = JSON.parse(
      await fs.readFile(path.join(output, 'analysis/ai-payload.json'), 'utf8'),
    );
    expect(payload.sha256).toMatch(/^[a-f0-9]{64}$/);
    await expect(runPrism(options(output))).rejects.toThrow('already exists');
    await runPrism({ ...options(output), force: true });
    expect((await fs.readdir(temp)).some((p) => p.startsWith('inspect.backup-'))).toBe(true);
  });
  it('requires cloud consent even when keys are configured', async () => {
    const output = path.join(temp, 'consent');
    const result = await runPrism({ ...options(output), inspect: false, offline: false });
    expect(result.requiresApproval).toBe(true);
    expect(result.pptx).toBeUndefined();
  });
  it('rejects a changed payload approval', async () => {
    await expect(
      runPrism({ ...options(path.join(temp, 'mismatch')), approvedPayload: '0'.repeat(64) }),
    ).rejects.toThrow('hash changed');
  });
  it('never permits output to replace the input tree', async () => {
    await expect(runPrism({ ...options('examples/taskboard'), force: true })).rejects.toThrow(
      'repository root',
    );
  });
  it('preserves PPTX when LibreOffice is unavailable', async () => {
    vi.stubEnv('PRISM_SOFFICE', path.join(temp, 'missing-executable'));
    try {
      const result = await exportPdf(path.join(temp, 'source.pptx'), temp);
      expect(result.warning).toContain('install LibreOffice');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
