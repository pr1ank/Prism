import type { Mode } from '../types.js';
export type Section =
  | 'problem'
  | 'solution'
  | 'features'
  | 'difference'
  | 'architecture'
  | 'stack'
  | 'frontend'
  | 'backend'
  | 'database'
  | 'apis'
  | 'workflow'
  | 'integrations'
  | 'deployment'
  | 'audience'
  | 'business'
  | 'roadmap'
  | 'demo'
  | 'impact'
  | 'metrics'
  | 'closing';
export const templates: Record<Mode, Section[]> = {
  investor: [
    'problem',
    'solution',
    'features',
    'difference',
    'architecture',
    'audience',
    'business',
    'roadmap',
    'closing',
  ],
  technical: [
    'stack',
    'architecture',
    'frontend',
    'backend',
    'database',
    'apis',
    'workflow',
    'integrations',
    'deployment',
    'closing',
  ],
  hackathon: [
    'problem',
    'solution',
    'difference',
    'demo',
    'stack',
    'architecture',
    'impact',
    'roadmap',
    'closing',
  ],
  'product-demo': ['audience', 'workflow', 'features', 'demo', 'stack', 'roadmap', 'closing'],
  overview: [
    'solution',
    'features',
    'stack',
    'architecture',
    'workflow',
    'metrics',
    'roadmap',
    'closing',
  ],
};
export const modeLabels: Record<Mode, string> = {
  investor: 'Investor pitch',
  technical: 'Technical architecture',
  hackathon: 'Hackathon presentation',
  'product-demo': 'Product demonstration',
  overview: 'Project overview',
};
