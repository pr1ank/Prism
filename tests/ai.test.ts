import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseNarrative } from '../src/ai/structuredOutput.js';
import { claim } from '../src/intelligence/productAnalyzer.js';
import { postJson } from '../src/ai/providers/http.js';
import { gemini } from '../src/ai/providers/gemini.js';
import { openai } from '../src/ai/providers/openai.js';
import { ollama } from '../src/ai/providers/ollama.js';
import { buildPayload } from '../src/ai/prompts.js';
import { reason } from '../src/ai/providerFactory.js';
import { configSchema, type Narrative, type RepositoryAnalysis } from '../src/types.js';
const narrative: Narrative = {
  summary: claim('Task manager', 'Defines a tasks API.', ['e_1']),
  problem: claim('Unknown', 'Needs validation', [], 'missing'),
  audience: claim('Unknown', 'Needs validation', [], 'missing'),
  features: [claim('Tasks', 'Declares task routes.', ['e_1'])],
  workflows: [],
  differentiators: [],
  opportunities: [],
  missing: [],
};
afterEach(() => vi.unstubAllEnvs());
describe('structured intelligence', () => {
  it('downgrades model claims and rejects invented evidence', () => {
    expect(parseNarrative(JSON.stringify(narrative), new Set(['e_1'])).summary.status).toBe(
      'inferred',
    );
    expect(() => parseNarrative(JSON.stringify(narrative), new Set())).toThrow('outside');
    expect(() => parseNarrative('{"summary":"bad"}', new Set())).toThrow();
    expect(() =>
      parseNarrative(
        JSON.stringify({ ...narrative, summary: claim('Revenue', 'Earns $1M', ['e_1']) }),
        new Set(['e_1']),
      ),
    ).toThrow('business assertion');
  });
  it('bounds exact payloads and hashes changes', () => {
    const repo = {
      name: 'Example',
      evidence: Array.from({ length: 60 }, (_, i) => ({
        id: `e_${i}`,
        path: 'app.ts',
        line: i + 1,
        endLine: i + 1,
        kind: 'symbol',
        excerpt: 'x'.repeat(600),
      })),
    } as RepositoryAnalysis;
    const config = configSchema.parse({ contextChars: 4000, maxChunks: 2 });
    const payload = buildPayload(repo, config, 'test');
    expect(payload.chunks).toHaveLength(2);
    expect(payload.chunks.every((c) => c.prompt.length <= 4000)).toBe(true);
    expect(payload.coverage.omitted).toBeGreaterThan(0);
    expect(payload.sha256).not.toBe(
      buildPayload(repo, { ...config, mode: 'investor' }, 'test').sha256,
    );
  });
  it('runs the reasoning pipeline with a fixture provider and same reviewed prompt', async () => {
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
    const payload = buildPayload(repo, configSchema.parse({}), 'fixture');
    const generate = vi.fn(async () => JSON.stringify(narrative));
    const result = await reason(
      payload,
      { name: 'fixture', model: 'fixture', generate },
      narrative,
      undefined,
    );
    expect(result.features[0]?.status).toBe('inferred');
    expect(generate).toHaveBeenCalledWith(payload.system, payload.chunks[0]!.prompt, undefined);
  });
});
describe('provider contracts', () => {
  it.each([
    ['ENOTFOUND', 'hostname could not be resolved'],
    ['ECONNREFUSED', 'connection was refused'],
    ['UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'certificate validation failed'],
    ['UND_ERR_CONNECT_TIMEOUT', 'timed out'],
    ['ECONNRESET', 'No HTTP response was received'],
  ])('explains %s without exposing error payloads', async (code, message) => {
    const fetcher = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('sensitive provider data'), { cause: { code } }));
    await expect(postJson('https://example.com', {}, {}, { fetcher, retries: 0 })).rejects.toThrow(
      message,
    );
    await expect(
      postJson('https://example.com', {}, {}, { fetcher, retries: 0 }),
    ).rejects.not.toThrow('sensitive');
  });
  it('retries rate limits but hides provider error bodies', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response('secret', { status: 429 }))
      .mockResolvedValueOnce(Response.json({ ok: true }));
    expect(await postJson('https://example.com', {}, {}, { fetcher, delayMs: 0 })).toEqual({
      ok: true,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(
      postJson(
        'https://example.com',
        {},
        {},
        { fetcher: vi.fn().mockResolvedValue(new Response('private-value', { status: 401 })) },
      ),
    ).rejects.toThrow('HTTP 401');
  });
  it('handles cancellation', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      postJson('https://example.com', {}, {}, { signal: controller.signal }),
    ).rejects.toThrow();
  });
  it('sends Gemini JSON schema and reads a complete response', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const fetcher = vi.fn().mockResolvedValue(
      Response.json({
        candidates: [
          { finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(narrative) }] } },
        ],
      }),
    );
    expect(await gemini('test', 'system', 'prompt', { fetcher })).toBe(JSON.stringify(narrative));
    const body = JSON.parse(fetcher.mock.calls[0]![1].body);
    expect(body.generationConfig.responseJsonSchema.type).toBe('object');
  });
  it('sends OpenAI structured output and detects refusal', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    const fetcher = vi.fn().mockResolvedValue(
      Response.json({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(narrative) } }],
      }),
    );
    expect(await openai('test', 'system', 'prompt', { fetcher })).toBe(JSON.stringify(narrative));
    await expect(
      openai('test', 'system', 'prompt', {
        fetcher: vi
          .fn()
          .mockResolvedValue(Response.json({ choices: [{ message: { refusal: 'no' } }] })),
      }),
    ).rejects.toThrow('declined');
  });
  it('uses local Ollama and rejects incomplete generations', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(Response.json({ done: true, response: JSON.stringify(narrative) }));
    expect(await ollama('http://localhost:11434', 'test', 's', 'p', { fetcher })).toBe(
      JSON.stringify(narrative),
    );
    expect(fetcher.mock.calls[0]![0]).toBe('http://localhost:11434/api/generate');
    await expect(
      ollama('http://localhost:11434', 'test', 's', 'p', {
        fetcher: vi
          .fn()
          .mockResolvedValue(Response.json({ done: true, done_reason: 'length', response: '{}' })),
      }),
    ).rejects.toThrow('incomplete');
  });
});
