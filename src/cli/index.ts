#!/usr/bin/env node
import { createCommand } from './commands.js';
import { warn } from '../utils/logger.js';
const controller = new AbortController();
const interrupt = () => controller.abort(new Error('Interrupted'));
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);
try {
  await createCommand(controller.signal).parseAsync(process.argv);
} catch (error) {
  if (controller.signal.aborted || (error instanceof Error && error.name === 'ExitPromptError')) {
    warn('Interrupted. Incomplete output was discarded.');
    process.exitCode = 130;
  } else {
    warn(error instanceof Error ? error.message : 'PRISM failed.');
    process.exitCode = 1;
  }
} finally {
  process.removeListener('SIGINT', interrupt);
  process.removeListener('SIGTERM', interrupt);
}
