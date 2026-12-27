import { postJson, type HttpOptions } from './http.js';
import { responseSchema } from '../structuredOutput.js';
export async function openai(
  model: string,
  system: string,
  prompt: string,
  options: HttpOptions = {},
): Promise<string> {
  const key = process.env.OPENAI_API_KEY;
  if (!key)
    throw new Error('Set OPENAI_API_KEY in your shell, or use --offline / --provider ollama.');
  const data = await postJson(
    'https://api.openai.com/v1/chat/completions',
    {
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'prism_narrative', strict: true, schema: responseSchema },
      },
      max_completion_tokens: 8192,
    },
    { Authorization: `Bearer ${key}` },
    options,
  );
  const choice = data.choices?.[0];
  if (choice?.message?.refusal)
    throw new Error('OpenAI declined this analysis. No output was accepted.');
  if (choice?.finish_reason !== 'stop' || typeof choice?.message?.content !== 'string')
    throw new Error(
      'OpenAI returned an incomplete response. Try a different model or smaller context.',
    );
  return choice.message.content;
}
