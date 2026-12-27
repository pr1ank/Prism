import { z } from 'zod';

export const modes = ['investor', 'technical', 'hackathon', 'product-demo', 'overview'] as const;
export const themes = ['minimal', 'dark', 'startup', 'corporate', 'academic'] as const;
export const providers = ['gemini', 'openai', 'ollama'] as const;
export type Mode = (typeof modes)[number];
export type ThemeName = (typeof themes)[number];
export type ProviderName = (typeof providers)[number];
export interface SourceFile {
  path: string;
  language: string;
  content: string;
  hash: string;
  bytes: number;
}
export interface Evidence {
  id: string;
  path: string;
  line: number;
  endLine: number;
  excerpt: string;
  kind: string;
}
export interface Observation {
  name: string;
  kind: 'route' | 'symbol' | 'import' | 'model' | 'page' | 'config';
  value: string;
  evidence: string;
}
export interface Dependency {
  name: string;
  ecosystem: string;
  development: boolean;
  evidence: string;
}
export interface Technology {
  name: string;
  category: string;
  evidence: string[];
}
export interface ScanResult {
  name: string;
  root: string;
  files: SourceFile[];
  assets: string[];
  skipped: Record<string, number>;
  warnings: string[];
  tree: string;
  languages: Record<string, number>;
  git: { branch?: string; commit?: string };
}
export interface RepositoryAnalysis {
  name: string;
  files: number;
  languages: Record<string, number>;
  tree: string;
  git: ScanResult['git'];
  evidence: Evidence[];
  observations: Observation[];
  dependencies: Dependency[];
  technologies: Technology[];
  edges: { from: string; to: string; evidence: string }[];
  warnings: string[];
  skipped: Record<string, number>;
}
export const claimSchema = z
  .object({
    title: z.string().min(1).max(70),
    description: z.string().min(1).max(320),
    status: z.enum(['verified', 'inferred', 'missing', 'suggested']),
    evidence: z.array(z.string()).max(12),
    confidence: z.number().min(0).max(1),
  })
  .strict();
export type Claim = z.infer<typeof claimSchema>;
export const narrativeSchema = z
  .object({
    summary: claimSchema,
    problem: claimSchema,
    audience: claimSchema,
    features: z.array(claimSchema).max(16),
    workflows: z.array(claimSchema).max(10),
    differentiators: z.array(claimSchema).max(6),
    opportunities: z.array(claimSchema).max(8),
    missing: z.array(z.string().max(160)).max(10),
  })
  .strict();
export type Narrative = z.infer<typeof narrativeSchema>;
export interface Slide {
  title: string;
  subtitle?: string;
  layout:
    | 'title'
    | 'split'
    | 'cards'
    | 'diagram'
    | 'stack'
    | 'workflow'
    | 'timeline'
    | 'comparison'
    | 'metrics'
    | 'image'
    | 'closing';
  claims: Claim[];
  diagram?: 'architecture' | 'workflow';
  image?: string;
  metrics?: { label: string; value: number }[];
}
export const configSchema = z
  .object({
    mode: z.enum(modes).default('overview'),
    theme: z.enum(themes).default('dark'),
    provider: z.enum(providers).default('gemini'),
    model: z.string().min(1).max(100).optional(),
    format: z.enum(['pptx', 'pdf', 'both']).default('both'),
    output: z.string().default('prism-output'),
    assets: z.string().optional(),
    exclude: z.array(z.string()).default([]),
    maxFileBytes: z.number().int().min(1024).max(2_000_000).default(128_000),
    maxFiles: z.number().int().min(1).max(50_000).default(5000),
    maxTotalBytes: z.number().int().min(1024).max(100_000_000).default(8_000_000),
    contextChars: z.number().int().min(4000).max(100_000).default(24_000),
    maxChunks: z.number().int().min(1).max(50).default(8),
    ollamaUrl: z.string().url().default('http://127.0.0.1:11434'),
  })
  .strict();
export type Config = z.infer<typeof configSchema>;
export interface RunOptions extends Config {
  repository: string;
  offline: boolean;
  interactive: boolean;
  allowCloud: boolean;
  inspect: boolean;
  force: boolean;
  cache: boolean;
  approvedPayload?: string;
  signal?: AbortSignal;
}
