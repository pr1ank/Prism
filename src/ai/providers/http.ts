import { setTimeout as delay } from 'node:timers/promises';
export interface HttpOptions {
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  timeoutMs?: number;
  retries?: number;
  delayMs?: number;
}
export async function postJson(
  url: string,
  body: unknown,
  headers: Record<string, string>,
  options: HttpOptions = {},
): Promise<any> {
  const retries = options.retries ?? 2;
  for (let attempt = 0; attempt <= retries; attempt++) {
    options.signal?.throwIfAborted();
    let response: Response;
    try {
      response = await (options.fetcher ?? fetch)(url, {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.any([
          AbortSignal.timeout(options.timeoutMs ?? 90_000),
          ...(options.signal ? [options.signal] : []),
        ]),
      });
    } catch {
      options.signal?.throwIfAborted();
      if (attempt === retries)
        throw new Error(
          'AI connection failed or timed out. Check provider availability and network access.',
        );
      await delay((options.delayMs ?? 750) * 2 ** attempt, undefined, { signal: options.signal });
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        await delay((options.delayMs ?? 750) * 2 ** attempt, undefined, { signal: options.signal });
        continue;
      }
      throw new Error(
        `AI provider returned HTTP ${response.status}. ${response.status === 401 || response.status === 403 ? 'Check your API key and permissions.' : response.status === 404 ? 'Check the configured model name.' : 'Check quota or provider availability.'}`,
      );
    }
    // Do not log provider bodies: they can echo keys or repository data.
    const reader = response.body?.getReader();
    if (!reader) throw new Error('AI provider returned an empty response.');
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 2_000_000) throw new Error('AI response exceeds the 2 MB limit.');
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new Error('AI provider returned invalid JSON.');
    }
  }
  throw new Error('AI request failed.');
}
