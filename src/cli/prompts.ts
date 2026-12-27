import { select, confirm } from '@inquirer/prompts';
import { modes, providers, type Config } from '../types.js';
import { modeLabels } from '../templates/index.js';
export async function promptPreferences(config: Config, provided: Set<string>): Promise<Config> {
  if (!provided.has('mode'))
    config.mode = await select({
      message: 'What would you like to create?',
      choices: modes.map((value) => ({ value, name: modeLabels[value] })),
      default: config.mode,
    });
  if (!provided.has('provider'))
    config.provider = await select({
      message: 'Select AI provider',
      choices: providers.map((value) => ({
        value,
        name: value === 'gemini' ? 'Gemini' : value === 'openai' ? 'OpenAI' : 'Ollama (local)',
      })),
      default: config.provider,
    });
  return config;
}
export async function consent(file: string, sha: string): Promise<boolean> {
  console.log(
    `\n  Sanitized source excerpts, relative paths and evidence IDs will be sent to your provider.\n  Inspect the exact prompts at: ${file}\n  SHA-256: ${sha}\n  Automatic redaction is best effort. Review confidential material before proceeding.\n`,
  );
  return confirm({ message: 'Send this payload to the selected cloud provider?', default: false });
}
