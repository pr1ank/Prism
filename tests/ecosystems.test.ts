import { describe, expect, it } from 'vitest';
import { dependenciesIn } from '../src/scanner/dependencyAnalyzer.js';
import { configSignals } from '../src/scanner/configAnalyzer.js';
import { languageFor } from '../src/scanner/languageDetector.js';
import type { SourceFile } from '../src/types.js';
const file = (path: string, content: string): SourceFile => ({
  path,
  content,
  language: languageFor(path),
  hash: 'fixture',
  bytes: content.length,
});
describe('ecosystem manifests', () => {
  it.each([
    ['Cargo.toml', '[dependencies]\naxum = "0.8"\ntokio = { version = "1" }', 'axum', 'cargo'],
    [
      'go.mod',
      'module example.com/app\nrequire (\n github.com/gin-gonic/gin v1.10.0\n)',
      'github.com/gin-gonic/gin',
      'go',
    ],
    [
      'pom.xml',
      '<dependency><artifactId>spring-boot-starter-web</artifactId></dependency>',
      'spring-boot-starter-web',
      'maven',
    ],
    [
      'build.gradle',
      "implementation 'org.springframework.boot:spring-boot-starter-web:3.4.0'",
      'org.springframework.boot:spring-boot-starter-web:3.4.0',
      'gradle',
    ],
    ['pyproject.toml', '[project]\ndependencies = [\n "fastapi>=0.115",\n]', 'fastapi', 'pip'],
    [
      'pyproject.toml',
      '[tool.poetry.dependencies]\npython = "^3.12"\ndjango = "^5"',
      'django',
      'pip',
    ],
  ])('parses %s dependencies', (path, content, name, ecosystem) => {
    expect(dependenciesIn(file(path, content))).toEqual(
      expect.arrayContaining([expect.objectContaining({ name, ecosystem })]),
    );
  });
  it('detects databases from configuration without reading connection values', () => {
    expect(
      configSignals(
        file(
          'compose.yml',
          'services:\n  db:\n    image: postgres:17\n  cache:\n    image: redis:7',
        ),
      ).map((s) => s.name),
    ).toEqual(['PostgreSQL', 'Redis']);
    expect(
      configSignals(file('schema.prisma', 'datasource db {\n provider = "postgresql"\n}'))[0],
    ).toMatchObject({ name: 'PostgreSQL', line: 2 });
  });
  it.each([
    ['main.c', 'C'],
    ['main.cpp', 'C++'],
    ['main.rs', 'Rust'],
    ['main.go', 'Go'],
    ['App.java', 'Java'],
    ['page.tsx', 'TypeScript'],
    ['main.py', 'Python'],
  ])('detects %s language', (path, language) => expect(languageFor(path)).toBe(language));
});
