import type { SourceFile } from '../types.js';
export interface ConfigSignal {
  name: string;
  category: string;
  line: number;
}
export function configSignals(file: SourceFile): ConfigSignal[] {
  const signals: ConfigSignal[] = [];
  const allowed = /\.(?:prisma|ya?ml|toml|properties|json)$|Dockerfile|CMakeLists\.txt$/i.test(
    file.path,
  );
  if (!allowed) return signals;
  const rules: [RegExp, string, string][] = [
    [/^\s*provider\s*=\s*["']postgresql["']/, 'PostgreSQL', 'Database'],
    [/^\s*provider\s*=\s*["']mongodb["']/, 'MongoDB', 'Database'],
    [/^\s*image:\s*["']?(?:[\w./-]+\/)?postgres(?::|["'\s]|$)/i, 'PostgreSQL', 'Database'],
    [/^\s*image:\s*["']?(?:[\w./-]+\/)?mongo(?::|["'\s]|$)/i, 'MongoDB', 'Database'],
    [/^\s*image:\s*["']?(?:[\w./-]+\/)?redis(?::|["'\s]|$)/i, 'Redis', 'Database'],
    [/^\s*FROM\s+node(?::|\s|$)/i, 'Node.js', 'Runtime'],
    [/^\s*kind:\s*(?:Deployment|StatefulSet|Service)\s*$/, 'Kubernetes', 'Deployment'],
    [/^\s*cmake_minimum_required\(/i, 'CMake', 'Build'],
  ];
  file.content.split('\n').forEach((line, i) => {
    for (const [rule, name, category] of rules)
      if (rule.test(line)) signals.push({ name, category, line: i + 1 });
  });
  return signals;
}
