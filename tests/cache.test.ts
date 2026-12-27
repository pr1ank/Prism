import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { expect, it, vi } from 'vitest';
import { reason } from '../src/ai/providerFactory.js';
import { claim } from '../src/intelligence/productAnalyzer.js';
import { buildPayload } from '../src/ai/prompts.js';
import { configSchema, type Narrative, type RepositoryAnalysis } from '../src/types.js';
it('reuses validated cache entries and invalidates them when source changes', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'prism-cache-'));
  try {
    const repo = {
      name: 'Example',
      evidence: [
        {
          id: 'e_1',
          path: 'app.ts',
          line: 1,
          endLine: 1,
          kind: 'route',
          excerpt: "app.get('/tasks', list)",
        },
      ],
    } as RepositoryAnalysis;
    const narrative: Narrative = {
      summary: claim('Tasks', 'Task declarations', ['e_1']),
      problem: claim('Unknown', 'Unknown', [], 'missing'),
      audience: claim('Unknown', 'Unknown', [], 'missing'),
      features: [],
      workflows: [],
      differentiators: [],
      opportunities: [],
      missing: [],
    };
    const generate = vi.fn(async () => JSON.stringify(narrative));
    const provider = { name: 'fixture', model: 'test', generate };
    const payload = buildPayload(repo, configSchema.parse({}), 'test');
    await reason(payload, provider, narrative, directory);
    await reason(payload, provider, narrative, directory);
    expect(generate).toHaveBeenCalledTimes(1);
    repo.evidence[0]!.excerpt = "app.get('/changed', list)";
    await reason(
      buildPayload(repo, configSchema.parse({}), 'test'),
      provider,
      narrative,
      directory,
    );
    expect(generate).toHaveBeenCalledTimes(2);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
