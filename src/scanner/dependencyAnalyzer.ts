import type { SourceFile } from '../types.js';
export interface DetectedDependency {
  name: string;
  ecosystem: string;
  development: boolean;
  line: number;
}
export function dependenciesIn(file: SourceFile): DetectedDependency[] {
  const output: DetectedDependency[] = [];
  const add = (name: string, ecosystem: string, development = false, line = 1) => {
    if (name.length < 160) output.push({ name, ecosystem, development, line });
  };
  if (file.path.endsWith('package.json')) {
    try {
      const p = JSON.parse(file.content);
      for (const group of [
        'dependencies',
        'devDependencies',
        'peerDependencies',
        'optionalDependencies',
      ])
        for (const name of Object.keys(p[group] ?? {}))
          add(
            name,
            'npm',
            group === 'devDependencies',
            Math.max(
              1,
              file.content.slice(0, file.content.indexOf(`"${name}"`)).split('\n').length,
            ),
          );
    } catch {
      /* Malformed manifests remain source evidence. */
    }
  }
  file.content.split('\n').forEach((line, index) => {
    let match: RegExpMatchArray | null;
    if (
      /requirements[^/]*\.txt$/.test(file.path) &&
      (match = line.match(/^\s*([A-Za-z][\w.-]*)(?:\[.*?\])?\s*(?:[<=>~!]|$)/))
    )
      add(match[1]!, 'pip', false, index + 1);
    if (
      /pyproject\.toml$/.test(file.path) &&
      (match = line.match(/^\s*["']([A-Za-z][\w.-]*)(?:\[.*?\])?(?:[<=>~!\s][^"']*)?["']/))
    )
      add(match[1]!, 'pip', false, index + 1);
    if (
      /go\.mod$/.test(file.path) &&
      (match = line.match(/^\s*(?:require\s+)?([\w.-]+\/[\w./-]+)\s+v[\w.+-]+/))
    )
      add(match[1]!, 'go', false, index + 1);
    if (/pom\.xml$/.test(file.path) && (match = line.match(/<artifactId>([^<]+)<\/artifactId>/)))
      add(match[1]!, 'maven', false, index + 1);
    if (
      /build\.gradle/.test(file.path) &&
      (match = line.match(
        /(?:implementation|api|compileOnly|runtimeOnly|testImplementation)\s*\(?["']([^"']+)["']/,
      ))
    )
      add(match[1]!, 'gradle', /testImplementation/.test(line), index + 1);
  });
  if (/(?:Cargo|pyproject)\.toml$/.test(file.path)) {
    let section = '';
    file.content.split('\n').forEach((line, index) => {
      const header = line.match(/^\s*\[([^\]]+)\]/);
      if (header) section = header[1]!;
      if (/(?:^|\.)(?:dev-)?dependencies$/.test(section)) {
        const m = line.match(/^\s*([\w.-]+)\s*=/);
        if (m && m[1] !== 'python')
          add(
            m[1]!,
            file.path.endsWith('Cargo.toml') ? 'cargo' : 'pip',
            section.includes('dev'),
            index + 1,
          );
      }
    });
  }
  return output;
}
export const technologyRules: [RegExp, string, string][] = [
  [/^react$/i, 'React', 'Frontend'],
  [/^next$/i, 'Next.js', 'Frontend'],
  [/^vue$/i, 'Vue', 'Frontend'],
  [/^@angular\/core$/i, 'Angular', 'Frontend'],
  [/^svelte$/i, 'Svelte', 'Frontend'],
  [/^express$/i, 'Express', 'Backend'],
  [/^fastify$/i, 'Fastify', 'Backend'],
  [/^fastapi$/i, 'FastAPI', 'Backend'],
  [/^django$/i, 'Django', 'Backend'],
  [/^flask$/i, 'Flask', 'Backend'],
  [/spring-boot/i, 'Spring Boot', 'Backend'],
  [/gin-gonic/i, 'Gin', 'Backend'],
  [/^actix-web$|^axum$/i, 'Rust web framework', 'Backend'],
  [/^(?:pg|psycopg[\w-]*|asyncpg|postgres(?:ql)?|tokio-postgres)$/i, 'PostgreSQL', 'Database'],
  [/^(?:mongodb|mongoose|pymongo|motor)$/i, 'MongoDB', 'Database'],
  [/^(?:redis|ioredis)$/i, 'Redis', 'Database'],
  [/prisma/i, 'Prisma', 'Data access'],
  [/sqlalchemy/i, 'SQLAlchemy', 'Data access'],
  [/^sqlx$/i, 'SQLx', 'Data access'],
  [/passport|next-auth|@auth\//i, 'Authentication library', 'Authentication'],
  [/jsonwebtoken|pyjwt/i, 'JWT library', 'Authentication'],
  [/firebase/i, 'Firebase', 'Cloud'],
  [/aws-sdk|boto3|software.amazon.awssdk/i, 'AWS SDK', 'Cloud'],
  [/^@azure\//i, 'Azure SDK', 'Cloud'],
  [/google-cloud/i, 'Google Cloud SDK', 'Cloud'],
  [/^stripe$/i, 'Stripe SDK', 'Integration'],
  [/^openai$/i, 'OpenAI SDK', 'Integration'],
  [/^@google\/genai$|google-genai/i, 'Gemini SDK', 'Integration'],
  [/vitest|jest|pytest|junit/i, 'Test framework', 'Testing'],
  [/^vite$|webpack|esbuild/i, 'Build tooling', 'Build'],
];
