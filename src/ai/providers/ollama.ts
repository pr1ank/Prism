import { postJson, type HttpOptions } from './http.js';
import { responseSchema } from '../structuredOutput.js';
import { localOllama } from '../../utils/security.js';
export async function ollama(
  url: string,
  model: string,
  system: string,
  prompt: string,
  options: HttpOptions = {},
): Promise<string> {
  const data = await postJson(
    `${localOllama(url)}/api/generate`,
    {
      model,
      system,
      prompt,
      format: responseSchema,
      stream: false,
      options: { temperature: 0.2, num_ctx: 32768, num_predict: 8192 },
    },
    {},
    { timeoutMs: 180_000, ...options },
  );
  if (data.done !== true || data.done_reason === 'length' || typeof data.response !== 'string')
    throw new Error(
      'Ollama returned an incomplete response. Check model context and availability.',
    );
  return data.response;
}
