import chalk from 'chalk';
import ora from 'ora';
import { sanitize } from './security.js';
export function banner(): void {
  console.log(
    chalk.hex('#A78BFA')('\n  /\\   PRISM\n /__\\  Code in. Story out.\n') +
      chalk.dim('  v1.0.0\n'),
  );
}
export function log(message: string): void {
  console.log(`  ${sanitize(message)}`);
}
export function warn(message: string): void {
  console.error(chalk.yellow(`  ! ${sanitize(message)}`));
}
export async function step<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const spinner = ora({
    text: label,
    color: 'magenta',
    isEnabled: Boolean(process.stdout.isTTY),
    isSilent: !process.stdout.isTTY,
  }).start();
  try {
    const result = await fn();
    if (process.stdout.isTTY) spinner.succeed();
    else log(`✓ ${label}`);
    return result;
  } catch (error) {
    spinner.stop();
    throw error;
  }
}
