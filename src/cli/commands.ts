import fs from 'node:fs/promises';
import path from 'node:path';
import { Command, Option, InvalidArgumentError } from 'commander';
import { configSchema, modes, providers, themes, type RunOptions } from '../types.js';
import { exists } from '../utils/fileUtils.js';
import { banner, log } from '../utils/logger.js';
import { runPrism } from '../pipeline.js';
import { promptPreferences, promptApiKey, consent } from './prompts.js';
const positive = (value: string) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0)
    throw new InvalidArgumentError('Expected a positive integer.');
  return n;
};
export function createCommand(signal?: AbortSignal): Command {
  const program = new Command('prism')
    .description(
      'PRISM — Code in. Story out.\nTurn repository evidence into editable presentations.',
    )
    .version('1.0.0')
    .argument('[repository]', 'local project directory', '.')
    .addOption(new Option('--mode <mode>', 'presentation audience').choices([...modes]))
    .addOption(
      new Option('--provider <provider>', 'AI provider (default: gemini)').choices([...providers]),
    )
    .addOption(new Option('--theme <theme>', 'visual theme (default: dark)').choices([...themes]))
    .addOption(
      new Option('--format <format>', 'export format (PPTX is always retained)').choices([
        'pptx',
        'pdf',
        'both',
      ]),
    )
    .option('--model <name>', 'override provider model')
    .option('--output <directory>', 'output directory (default: ./prism-output)')
    .option('--assets <directory>', 'user-supplied product screenshots')
    .option('--config <file>', 'JSON configuration (default: <repository>/prism.config.json)')
    .option('--exclude <glob...>', 'additional exclusions, relative to repository')
    .option('--max-file-bytes <bytes>', 'per-file size limit', positive)
    .option('--max-files <count>', 'maximum source files', positive)
    .option('--max-total-bytes <bytes>', 'total scan size limit', positive)
    .option('--context-chars <count>', 'maximum evidence characters per AI request', positive)
    .option('--max-chunks <count>', 'maximum AI requests', positive)
    .option('--ollama-url <url>', 'loopback Ollama URL')
    .option('--offline', 'use static analysis only, without an AI provider', false)
    .option('--inspect', 'write the sanitized AI payload without sending it', false)
    .option('--allow-cloud', 'explicitly consent to sending sanitized evidence', false)
    .option('--approved-payload <sha256>', 'consent only if this inspected payload hash matches')
    .option('--no-interactive', 'disable all prompts')
    .option('--no-cache', 'disable local AI result caching')
    .option('--force', 'replace output while preserving a timestamped backup', false)
    .addHelpText(
      'after',
      '\nCloud keys: GEMINI_API_KEY or OPENAI_API_KEY (shell environment only).\nOffline demo: prism examples/taskboard --offline --no-interactive\nReview first: prism . --inspect --output ./prism-review\nThe npm package prism belongs to another project. This package is prism-code-story.\n',
    );
  program.action(async (repository: string, raw: Record<string, unknown>) => {
    const configPath = raw.config
      ? path.resolve(String(raw.config))
      : path.resolve(repository, 'prism.config.json');
    let preferences: Record<string, unknown> = {};
    if (await exists(configPath)) {
      if ((await fs.stat(configPath)).size > 64_000)
        throw new Error('Configuration exceeds 64 KB.');
      preferences = configSchema.partial().parse(JSON.parse(await fs.readFile(configPath, 'utf8')));
      for (const key of ['assets', 'output'])
        if (typeof preferences[key] === 'string')
          preferences[key] = path.resolve(path.dirname(configPath), preferences[key] as string);
    } else if (raw.config) throw new Error('Configuration file does not exist.');
    const overrides: Record<string, unknown> = {};
    for (const key of Object.keys(configSchema.shape))
      if (raw[key] !== undefined) overrides[key] = raw[key];
    let config = configSchema.parse({ ...preferences, ...overrides });
    const interactive = Boolean(raw.interactive && process.stdin.isTTY && process.stdout.isTTY);
    banner();
    if (interactive && !raw.offline && !raw.inspect)
      config = await promptPreferences(
        config,
        new Set([...Object.keys(preferences), ...Object.keys(overrides)]),
      );
    const options: RunOptions = {
      ...config,
      repository,
      offline: Boolean(raw.offline),
      inspect: Boolean(raw.inspect),
      allowCloud: Boolean(raw.allowCloud),
      force: Boolean(raw.force),
      cache: raw.cache !== false,
      interactive,
      approvedPayload: raw.approvedPayload as string | undefined,
      signal,
    };
    const result = await runPrism(
      options,
      interactive ? consent : undefined,
      interactive ? () => promptApiKey(config) : undefined,
    );
    if (result.requiresApproval) {
      process.exitCode = 2;
      return;
    }
    if (result.inspection) {
      log('Inspection complete. No data was sent.');
      return;
    }
    log(`\nPresentation ready: ${result.slideCount} slides`);
    log(result.pptx!);
    if (result.pdf) log(result.pdf);
    if (config.format !== 'pptx' && !result.pdf) process.exitCode = 2;
  });
  return program;
}
