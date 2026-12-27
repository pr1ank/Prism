import { afterEach, describe, expect, it, vi } from 'vitest';
import { password } from '@inquirer/prompts';
import { promptApiKey } from '../src/cli/prompts.js';
import { configSchema } from '../src/types.js';

vi.mock('@inquirer/prompts', () => ({ password: vi.fn(), select: vi.fn(), confirm: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('interactive API keys', () => {
  it.each(['openai', 'gemini'] as const)(
    'prompts securely for a missing %s key',
    async (provider) => {
      const variable = provider === 'openai' ? 'OPENAI_API_KEY' : 'GEMINI_API_KEY';
      vi.stubEnv(variable, '');
      vi.mocked(password).mockResolvedValue(' test-key ');
      await promptApiKey(configSchema.parse({ provider }));
      expect(password).toHaveBeenCalledWith(expect.objectContaining({ mask: '*' }));
      expect(process.env[variable]).toBe('test-key');
    },
  );

  it('reuses configured keys and does not ask for an Ollama key', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'existing-key');
    await promptApiKey(configSchema.parse({ provider: 'openai' }));
    await promptApiKey(configSchema.parse({ provider: 'ollama' }));
    expect(password).not.toHaveBeenCalled();
    expect(process.env.OPENAI_API_KEY).toBe('existing-key');
  });
});
