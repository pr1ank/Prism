import type { Claim, Narrative, RepositoryAnalysis } from '../types.js';
export function claim(
  title: string,
  description: string,
  evidence: string[] = [],
  status: Claim['status'] = 'verified',
): Claim {
  return {
    title: title.slice(0, 70),
    description: description.slice(0, 320),
    evidence: [...new Set(evidence)].slice(0, 12),
    status,
    confidence: status === 'verified' ? 0.98 : status === 'inferred' ? 0.65 : 0,
  };
}
export function staticNarrative(repo: RepositoryAnalysis): Narrative {
  const docs = repo.evidence.filter(
    (e) => e.kind === 'documentation' && /^README(?:\.[^/]+)?$/i.test(e.path),
  );
  const intro = docs.find(
    (e) => !/^\s*(?:#|```|[|!\[]|[-*]\s)/.test(e.excerpt) && e.excerpt.trim().length > 30,
  );
  const features: Claim[] = [];
  const routeGroups = new Map<string, typeof repo.observations>();
  for (const route of repo.observations.filter((o) => o.kind === 'route')) {
    const resource =
      route.value.split('/').filter((s) => s && !['api', 'v1', 'v2'].includes(s))[0] ??
      'application';
    const key = resource
      .replace(/[:{}]/g, '')
      .replace(/[^\w -]/g, ' ')
      .slice(0, 40);
    routeGroups.set(key, [...(routeGroups.get(key) ?? []), route]);
  }
  for (const [key, routes] of routeGroups)
    features.push(
      claim(
        `${key.charAt(0).toUpperCase() + key.slice(1)} API`,
        `Source declares ${routes
          .slice(0, 3)
          .map((r) => r.name)
          .join(', ')}${routes.length > 3 ? ' and additional routes' : ''}.`,
        routes.map((r) => r.evidence),
      ),
    );
  for (const model of repo.observations.filter((o) => o.kind === 'model').slice(0, 4))
    features.push(
      claim(
        `${model.name} data model`,
        'A data model declaration describes this application entity.',
        [model.evidence],
      ),
    );
  const pages = repo.observations.filter((o) => o.kind === 'page');
  if (pages.length)
    features.push(
      claim(
        'Application pages',
        `${pages.length} page ${pages.length === 1 ? 'module defines' : 'modules define'} part of the frontend.`,
        pages.map((p) => p.evidence),
      ),
    );
  for (const tech of repo.technologies.filter((t) =>
    ['Authentication', 'Integration'].includes(t.category),
  ))
    features.push(
      claim(
        tech.name,
        `The project declares ${tech.name}. Dependency presence does not establish a complete integration.`,
        tech.evidence,
      ),
    );
  const documentedFeatures = repo.evidence
    .filter((e) => e.kind === 'documentation-feature' && /^README(?:\.[^/]+)?$/i.test(e.path))
    .slice(0, 8)
    .map((e) =>
      claim('Documented capability', `README describes: ${e.excerpt}`, [e.id], 'inferred'),
    );
  const workflows = repo.edges
    .slice(0, 6)
    .map((e) =>
      claim(
        'Module relationship',
        `${e.from} imports ${e.to}. This shows a source dependency, not execution order.`,
        [e.evidence],
      ),
    );
  return {
    summary: intro
      ? claim(repo.name, intro.excerpt.split('\n')[0]!.trim(), [intro.id], 'inferred')
      : claim(
          repo.name,
          'No product description was found in the root README. Review the source observations with the project team.',
          [],
          'missing',
        ),
    problem: claim(
      'Problem to validate',
      'The repository does not establish a validated customer problem.',
      [],
      'missing',
    ),
    audience: claim(
      'Audience to validate',
      'Target users and their needs require confirmation from the project team.',
      [],
      'missing',
    ),
    features: [...documentedFeatures, ...features].slice(0, 16),
    workflows,
    differentiators: [],
    opportunities: [
      claim(
        'Validate the user journey',
        'Demonstrate the key workflow with representative users and record the results.',
        [],
        'suggested',
      ),
      claim(
        'Confirm operational readiness',
        'Review tests, deployment configuration and documented limits before production use.',
        [],
        'suggested',
      ),
    ],
    missing: [
      'Customer validation, traction and revenue are not established by this analysis.',
      'Pricing, market size, partnerships and competitive comparisons need independent evidence.',
    ],
  };
}
