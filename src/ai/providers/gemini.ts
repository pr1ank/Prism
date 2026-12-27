import { postJson, type HttpOptions } from './http.js';
import { responseSchema } from '../structuredOutput.js';
export async function gemini(
  model: string,
  system: string,
  prompt: string,
  options: HttpOptions = {},
): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key)
    throw new Error('Set GEMINI_API_KEY in your shell, or use --offline / --provider ollama.');
  const data = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: responseSchema,
        temperature: 0.2,
        maxOutputTokens: 8192,
      },
    },
    { 'x-goog-api-key': key },
    options,
  );
  const candidate = data.candidates?.[0];
  if (candidate?.finishReason !== 'STOP')
    throw new Error(
      'Gemini did not return a complete response. Try a different model or a smaller context.',
    );
  const text = candidate.content?.parts
    ?.filter((p: any) => !p.thought)
    .map((p: any) => p.text ?? '')
    .join('');
  if (!text) throw new Error('Gemini returned no text.');
  return text;
}
