export { scanRepository } from './scanner/fileScanner.js';
export { analyzeRepository } from './intelligence/repositoryAnalyzer.js';
export { staticNarrative } from './intelligence/productAnalyzer.js';
export { buildPayload } from './ai/prompts.js';
export { createProvider } from './ai/providerFactory.js';
export { planSlides } from './presentation/slidePlanner.js';
export { runPrism } from './pipeline.js';
export { configSchema, narrativeSchema } from './types.js';
export type * from './types.js';
