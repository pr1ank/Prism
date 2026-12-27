import path from 'node:path';
import { createHash } from 'node:crypto';

// Denied regardless of .gitignore, user globs or whether Git tracks the file.
export function sensitivePath(file: string): boolean {
  return file
    .split(/[\\/]/)
    .some(
      (part) =>
        /^\.env(?:\.|$)/i.test(part) ||
        /^(?:\.ssh|\.aws|\.azure|\.kube|\.gnupg|\.npmrc|\.netrc|\.pypirc)$/i.test(part) ||
        /(?:^|[._-])(?:credentials?|secrets?|tokens?|private[-_]?key)(?:[._-]|$)/i.test(part) ||
        /^(?:id_rsa|id_dsa|id_ed25519|id_ecdsa)(?:\.|$)/i.test(part) ||
        /\.(?:pem|key|p12|pfx|jks|keystore|crt|cer|sqlite|sqlite3|db|csv|parquet|zip|gz|tgz|exe|dll|bin|pdf|pptx|lock)$/i.test(
          part,
        ) ||
        /^(?:package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|poetry\.lock|Cargo\.lock)$/i.test(
          part,
        ),
    );
}
export function sanitize(input: string): string {
  return input
    .replace(
      /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,
      (block) => '[REDACTED PRIVATE KEY]' + '\n'.repeat((block.match(/\n/g) ?? []).length),
    )
    .replace(
      /\b(?:sk-[a-zA-Z0-9_-]{16,}|AIza[\w-]{25,}|gh[pousr]_[\w]{20,}|github_pat_[\w]{20,}|AKIA[A-Z0-9]{16}|xox[baprs]-[\w-]{10,})\b/g,
      '[REDACTED]',
    )
    .replace(/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]+/g, '[REDACTED JWT]')
    .replace(
      /(\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|authorization|secret|token)\b["']?\s*[:=]\s*)(["'`])[^\r\n]*?\2/gi,
      '$1"[REDACTED]"',
    )
    .replace(
      /(\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password|passwd|authorization|secret|token)\b\s*[:=]\s*)(?!["'`])[^\s,;}]+/gi,
      '$1[REDACTED]',
    )
    .replace(/\b(Bearer|Basic)[ \t]+[A-Za-z0-9+/_=.:-]+/gi, '$1 [REDACTED]')
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[REDACTED]@')
    .replace(/([?&](?:key|token|api_key|secret|password)=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, '')
    .replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');
}
export function hash(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}
export function within(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
}
export function localOllama(url: string): string {
  const parsed = new URL(url);
  if (
    !['http:', 'https:'].includes(parsed.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    !['', '/'].includes(parsed.pathname)
  ) {
    throw new Error(
      'Ollama must use a loopback URL without credentials or a path. Remote Ollama endpoints are not supported.',
    );
  }
  return parsed.origin;
}
