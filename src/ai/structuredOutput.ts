import { z } from 'zod';
import { narrativeSchema, type Claim, type Narrative } from '../types.js';
import { sanitize } from '../utils/security.js';
export const responseSchema = z.toJSONSchema(narrativeSchema);
export function parseNarrative(raw: string, allowed: Set<string>): Narrative {
  const clean = raw
    .trim()
    .replace(/^```(?:json)?\s*/, '')
    .replace(/\s*```$/, '');
  const parsed = narrativeSchema.parse(JSON.parse(clean));
  const check = (c: Claim): Claim => {
    if (c.evidence.some((id) => !allowed.has(id)))
      throw new Error('AI output cited evidence outside its supplied context.');
    if (['verified', 'inferred'].includes(c.status) && !c.evidence.length)
      throw new Error('AI factual claim has no repository evidence.');
    if (
      !['suggested', 'missing'].includes(c.status) &&
      /(?:revenue|market share|valuation|paying customers|partnership|market size|traction|\bARR\b|\bMRR\b)/i.test(
        c.title + ' ' + c.description,
      )
    )
      throw new Error(
        'AI output contains a business assertion that repository evidence cannot validate.',
      );
    return {
      ...c,
      title: sanitize(c.title),
      description: sanitize(c.description),
      status: c.status === 'verified' ? 'inferred' : c.status,
      confidence: Math.min(c.confidence, 0.8),
    };
  };
  return {
    ...parsed,
    summary: check(parsed.summary),
    problem: check(parsed.problem),
    audience: check(parsed.audience),
    features: parsed.features.map(check),
    workflows: parsed.workflows.map(check),
    differentiators: parsed.differentiators.map(check),
    opportunities: parsed.opportunities.map((c) => ({
      ...check(c),
      status: 'suggested',
      confidence: 0,
    })),
    missing: parsed.missing.map(sanitize),
  };
}
