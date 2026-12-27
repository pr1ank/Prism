import path from 'node:path';
import ts from 'typescript';
import { dependenciesIn, technologyRules } from '../scanner/dependencyAnalyzer.js';
import { configSignals } from '../scanner/configAnalyzer.js';
import { hash } from '../utils/security.js';
import type {
  Evidence,
  Observation,
  RepositoryAnalysis,
  ScanResult,
  SourceFile,
} from '../types.js';

export function analyzeRepository(scan: ScanResult): RepositoryAnalysis {
  const result: RepositoryAnalysis = {
    name: scan.name,
    files: scan.files.length,
    languages: scan.languages,
    tree: scan.tree,
    git: scan.git,
    evidence: [],
    observations: [],
    dependencies: [],
    technologies: [],
    edges: [],
    warnings: [...scan.warnings],
    skipped: scan.skipped,
  };
  const evidence = new Map<string, Evidence>();
  const observationCounts = new Map<string, number>();
  const add = (file: SourceFile, line: number, kind: string, name: string, value: string) => {
    const lines = file.content.split('\n');
    const excerpt = lines
      .slice(line - 1, Math.min(line + 2, lines.length))
      .join('\n')
      .slice(0, 700);
    const id = `e_${hash(`${file.path}:${line}:${kind}:${value}`).slice(0, 16)}`;
    evidence.set(id, {
      id,
      path: file.path,
      line,
      endLine: Math.min(line + 2, lines.length),
      excerpt,
      kind,
    });
    return id;
  };
  const observe = (
    file: SourceFile,
    line: number,
    kind: Observation['kind'],
    name: string,
    value: string,
  ) => {
    const count = observationCounts.get(file.path) ?? 0;
    if (count >= 160) return;
    observationCounts.set(file.path, count + 1);
    const id = add(file, line, kind, name, value);
    result.observations.push({
      name: name.slice(0, 100),
      kind,
      value: value.slice(0, 240),
      evidence: id,
    });
  };
  for (const file of scan.files) {
    // Count reference material in scan coverage, but do not promote examples or
    // tests into the target application's production feature/technology index.
    if (
      /(?:^|\/)(?:tests?|__tests__|fixtures?|examples?|samples?)(?:\/)/i.test(file.path) ||
      /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file.path)
    )
      continue;
    for (const signal of configSignals(file)) {
      const id = add(file, signal.line, 'config', signal.name, signal.name);
      const existing = result.technologies.find((t) => t.name === signal.name);
      if (existing) existing.evidence.push(id);
      else
        result.technologies.push({ name: signal.name, category: signal.category, evidence: [id] });
    }
    for (const dep of dependenciesIn(file)) {
      const id = add(file, dep.line, 'dependency', dep.name, dep.name);
      result.dependencies.push({ ...dep, evidence: id });
      for (const [pattern, name, category] of technologyRules)
        if (pattern.test(dep.name)) {
          const existing = result.technologies.find((t) => t.name === name);
          if (existing) existing.evidence.push(id);
          else result.technologies.push({ name, category, evidence: [id] });
        }
    }
    if (file.language === 'TypeScript' || file.language === 'JavaScript') {
      const source = ts.createSourceFile(
        file.path,
        file.content,
        ts.ScriptTarget.Latest,
        true,
        /\.tsx$/.test(file.path)
          ? ts.ScriptKind.TSX
          : /\.jsx$/.test(file.path)
            ? ts.ScriptKind.JSX
            : undefined,
      );
      const visit = (node: ts.Node) => {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        if (
          (ts.isFunctionDeclaration(node) ||
            ts.isClassDeclaration(node) ||
            ts.isInterfaceDeclaration(node)) &&
          node.name
        )
          observe(file, line, 'symbol', node.name.getText(source), ts.SyntaxKind[node.kind]);
        if (
          ts.isVariableDeclaration(node) &&
          node.initializer &&
          (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
        )
          observe(file, line, 'symbol', node.name.getText(source), 'function');
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier))
          observe(file, line, 'import', node.moduleSpecifier.text, node.moduleSpecifier.text);
        if (ts.isCallExpression(node)) {
          if (
            ts.isIdentifier(node.expression) &&
            node.expression.text === 'require' &&
            node.arguments[0] &&
            ts.isStringLiteral(node.arguments[0])
          )
            observe(file, line, 'import', node.arguments[0].text, node.arguments[0].text);
          if (
            ts.isPropertyAccessExpression(node.expression) &&
            /^(get|post|put|patch|delete|options|head)$/.test(node.expression.name.text) &&
            /^(app|router|server|fastify|api)$/.test(node.expression.expression.getText(source)) &&
            node.arguments[0] &&
            ts.isStringLiteral(node.arguments[0])
          ) {
            observe(
              file,
              line,
              'route',
              `${node.expression.name.text.toUpperCase()} ${node.arguments[0].text}`,
              node.arguments[0].text,
            );
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
      if (
        /(?:^|\/)(?:pages|app)\//.test(file.path) &&
        /(?:page\.[jt]sx|pages\/.*\.[jt]sx)$/.test(file.path)
      )
        observe(file, 1, 'page', path.posix.basename(file.path), file.path);
      if (/(?:^|\/)app\/.*route\.[jt]s$/.test(file.path))
        observe(file, 1, 'route', 'Next.js route module', file.path);
    } else if (!['Markdown', 'Configuration', 'HTML', 'CSS', 'SCSS'].includes(file.language)) {
      let inBlock = false;
      file.content.split('\n').forEach((raw, index) => {
        const line = raw.trim();
        if (line.startsWith('/*')) inBlock = true;
        if (inBlock) {
          if (line.includes('*/')) inBlock = false;
          return;
        }
        if (/^(?:#|\/\/|\*|"""|''')/.test(line)) return;
        const definition =
          line.match(
            /^(?:pub\s+|async\s+|export\s+|public\s+|private\s+|static\s+)*(?:def|fn|func|class|struct|interface)\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
          ) ??
          (['C', 'C++', 'Java', 'C#'].includes(file.language)
            ? line.match(
                /^(?:(?:public|private|protected|static|virtual|inline|const|unsigned)\s+)*[\w:*<>[\]]+\s+([A-Za-z_]\w*)\s*\([^;]*\)\s*(?:const\s*)?\{/,
              )
            : null);
        if (definition)
          observe(file, index + 1, 'symbol', definition[1]!, 'definition (heuristic)');
        const imp = line.match(
          /^(?:from\s+([\w.]+)\s+import|import\s+["']?([\w./-]+)|use\s+([\w:]+)|#include\s*[<"]([^>"]+))/,
        );
        if (imp)
          observe(
            file,
            index + 1,
            'import',
            imp.slice(1).find(Boolean)!,
            imp.slice(1).find(Boolean)!,
          );
        const route =
          line.match(/@(?:app|router|api)\.(get|post|put|delete|patch)\(\s*["']([^"']+)/i) ??
          line.match(/@(Get|Post|Put|Delete|Patch)Mapping\(\s*["']([^"']+)/) ??
          (file.language === 'Go'
            ? line.match(/\b(?:router|r|app)\.(GET|POST|PUT|PATCH|DELETE)\(\s*"([^"]+)"/)
            : null);
        if (route)
          observe(file, index + 1, 'route', `${route[1]!.toUpperCase()} ${route[2]}`, route[2]!);
        const model = line.match(
          /^(?:model\s+(\w+)\s*\{|class\s+(\w+)\((?:[^)]*models\.Model|Base)[^)]*\)|CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?([\w]+))/i,
        );
        if (model)
          observe(file, index + 1, 'model', model.slice(1).find(Boolean)!, 'data model definition');
      });
    }
    if (/Dockerfile|(?:docker-)?compose.*\.ya?ml$/i.test(file.path)) {
      const id = add(file, 1, 'deployment', 'Docker', 'container configuration');
      const existing = result.technologies.find((t) => t.name === 'Docker');
      if (existing) existing.evidence.push(id);
      else result.technologies.push({ name: 'Docker', category: 'Deployment', evidence: [id] });
      observe(file, 1, 'config', 'Container configuration', file.path);
    }
    if (/(?:^|\/)README(?:\.[^/]+)?$/i.test(file.path)) {
      let fence: string | undefined;
      let section = '';
      file.content.split('\n').forEach((line, index) => {
        const trimmed = line.trim();
        const marker = trimmed.match(/^(`{3,}|~{3,})/);
        if (marker) {
          if (!fence) fence = marker[1]!;
          else if (marker[1]![0] === fence[0] && marker[1]!.length >= fence.length)
            fence = undefined;
          return;
        }
        if (fence) return;
        const heading = trimmed.match(/^#{1,6}\s+(.+)/);
        if (heading) {
          section = heading[1]!.toLowerCase();
          return;
        }
        if (!trimmed || /^(?:<|[|!\[]|[-*_]{3,}$)/.test(trimmed)) return;
        const prose = trimmed
          .replace(/^[-*+]\s+/, '')
          .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
          .replace(/[*_`]/g, '')
          .trim();
        if (prose.length < 30 || /^\*\*.*\*\*$/.test(trimmed)) return;
        const kind = /^(?:features|capabilities|key features|core features)$/.test(section)
          ? 'documentation-feature'
          : 'documentation';
        const id = add(file, index + 1, kind, 'README', line);
        evidence.set(id, {
          ...evidence.get(id)!,
          excerpt: prose.slice(0, 700),
          endLine: index + 1,
        });
      });
    }
  }
  const paths = new Set(scan.files.map((f) => f.path));
  for (const obs of result.observations.filter(
    (o) => o.kind === 'import' && o.value.startsWith('.'),
  )) {
    const from = evidence.get(obs.evidence)!.path;
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), obs.value));
    const candidates = [
      base,
      ...['.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx', '/index.js'].map(
        (ext) => base + ext,
      ),
      base.replace(/\.js$/, '.ts'),
    ];
    const to = candidates.find((p) => paths.has(p));
    if (to && to !== from) result.edges.push({ from, to, evidence: obs.evidence });
  }
  result.evidence = [...evidence.values()];
  result.warnings.push(
    'Static observations establish declarations, not runtime correctness. Non-JavaScript language extraction uses conservative heuristics.',
  );
  return result;
}
