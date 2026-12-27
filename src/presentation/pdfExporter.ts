import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
export async function findLibreOffice(): Promise<string | undefined> {
  const candidates = process.env.PRISM_SOFFICE
    ? [process.env.PRISM_SOFFICE]
    : process.platform === 'win32'
      ? [
          'C:/Program Files/LibreOffice/program/soffice.com',
          'C:/Program Files (x86)/LibreOffice/program/soffice.com',
          'soffice.com',
          'soffice.exe',
        ]
      : process.platform === 'darwin'
        ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice', 'soffice']
        : ['soffice', 'libreoffice'];
  for (let executable of candidates)
    try {
      if (process.platform === 'win32' && executable.endsWith('.exe')) {
        const consoleExe = executable.replace(/\.exe$/, '.com');
        try {
          await fs.access(consoleExe);
          executable = consoleExe;
        } catch {
          /* Use configured executable. */
        }
      }
      await exec(executable, ['--version'], { timeout: 20_000, windowsHide: true });
      return executable;
    } catch {
      /* Try next installation. */
    }
  return undefined;
}
export async function exportPdf(
  pptx: string,
  output: string,
  signal?: AbortSignal,
): Promise<{ file?: string; warning?: string }> {
  const executable = await findLibreOffice();
  if (!executable)
    return {
      warning:
        'PDF export unavailable: install LibreOffice and put soffice on PATH, or set PRISM_SOFFICE to its executable. The editable PPTX is ready. Re-run PRISM after installation.',
    };
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'prism-lo-'));
  try {
    await exec(
      executable,
      [
        `-env:UserInstallation=${pathToFileURL(profile).href}`,
        '--headless',
        '--nologo',
        '--nodefault',
        '--nofirststartwizard',
        '--convert-to',
        'pdf:impress_pdf_Export',
        '--outdir',
        output,
        pptx,
      ],
      { timeout: 120_000, windowsHide: true, signal, maxBuffer: 500_000 },
    );
    const pdf = path.join(output, path.basename(pptx, '.pptx') + '.pdf');
    if ((await fs.stat(pdf)).size < 100) throw new Error('Empty PDF');
    return { file: pdf };
  } catch {
    signal?.throwIfAborted();
    return {
      warning:
        'LibreOffice could not export the PDF. The PPTX is preserved. Check PRISM_SOFFICE, filesystem permissions and LibreOffice installation, then retry.',
    };
  } finally {
    await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}
