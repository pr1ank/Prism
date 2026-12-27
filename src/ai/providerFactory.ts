import fs from 'node:fs/promises';
import path from 'node:path';
import { gemini } from './providers/gemini.js';
import { openai } from './providers/openai.js';
import { ollama } from './providers/ollama.js';
import { parseNarrative } from './structuredOutput.js';
import { hash } from '../utils/security.js';
import { writeJson } from '../utils/fileUtils.js';
import type { Config, Narrative, ProviderName } from '../types.js';
import type { Payload } from './prompts.js';
export interface AIProvider {
  name: string;
  model: string;
  generate(system: string, prompt: string, signal?: AbortSignal): Promise<string>;
}
export const defaultModels: Record<ProviderName, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4.1-mini',
  ollama: 'llama3.1:8b',
};
export function createProvider(config: Config): AIProvider {
  const model = config.model ?? defaultModels[config.provider];
  return {
    name: config.provider,
    model,
    generate: (system, prompt, signal) =>
      config.provider === 'gemini'
        ? gemini(model, system, prompt, { signal })
        : config.provider === 'openai'
          ? openai(model, system, prompt, { signal })
          : ollama(config.ollamaUrl, model, system, prompt, { signal }),
  };
}
export async function reason(
  payload: Payload,
  provider: AIProvider,
  baseline: Narrative,
  cacheDir: string | undefined,
  signal?: AbortSignal,
  onChunk?: (done: number, total: number) => void,
): Promise<Narrative> {
  const narratives: Narrative[] = [];
  for (const [index, chunk] of payload.chunks.entries()) {
    signal?.throwIfAborted();
    const allowed = new Set(chunk.evidenceIds);
    const cacheKey = hash(
      JSON.stringify({
        v: 2,
        provider: provider.name,
        model: provider.model,
        system: payload.system,
        prompt: chunk.prompt,
      }),
    );
    const cacheFile = cacheDir ? path.join(cacheDir, `${cacheKey}.json`) : undefined;
    let narrative: Narrative | undefined;
    if (cacheFile)
      try {
        narrative = parseNarrative(await fs.readFile(cacheFile, 'utf8'), allowed);
      } catch {
        /* Invalid caches are ignored. */
      }
    if (!narrative) {
      // One structured-output retry, using precisely the same reviewed prompt.
      for (let attempt = 0; attempt < 2; attempt++) {
        const raw = await provider.generate(payload.system, chunk.prompt, signal);
        try {
          narrative = parseNarrative(raw, allowed);
          break;
        } catch {
          if (attempt === 1)
            throw new Error(
              'AI output failed schema or evidence validation twice. Use --offline or choose a different model.',
            );
        }
      }
      if (cacheFile) await writeJson(cacheFile, narrative);
    }
    narratives.push(narrative!);
    onChunk?.(index + 1, payload.chunks.length);
  }
  const first = narratives[0]!;
  const merge = (
    key: 'features' | 'workflows' | 'differentiators' | 'opportunities',
    limit: number,
  ) => {
    const seen = new Set<string>();
    return narratives
      .flatMap((n) => n[key])
      .filter((c) => {
        const id = c.title.toLowerCase();
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .slice(0, limit);
  };
  return {
    ...first,
    summary: narratives.find((n) => n.summary.status === 'inferred')?.summary ?? baseline.summary,
    features: merge('features', 16),
    workflows: merge('workflows', 10),
    differentiators: merge('differentiators', 6),
    opportunities: merge('opportunities', 8),
    missing: [...new Set([...baseline.missing, ...narratives.flatMap((n) => n.missing)])].slice(
      0,
      10,
    ),
  };
}
