import { claim } from '../intelligence/productAnalyzer.js';
import { templates, modeLabels } from '../templates/index.js';
import type { Claim, Mode, Narrative, RepositoryAnalysis, Slide } from '../types.js';
export function planSlides(
  repo: RepositoryAnalysis,
  narrative: Narrative,
  mode: Mode,
  assets: string[] = [],
  offline = false,
): Slide[] {
  const slides: Slide[] = [
    {
      title: repo.name,
      subtitle: `${modeLabels[mode]}${offline ? ' · Static analysis' : ''}`,
      layout: 'title',
      claims: [narrative.summary],
    },
  ];
  const missing = (title: string, description: string) => claim(title, description, [], 'missing');
  const category = (categories: string[]) =>
    repo.technologies
      .filter((t) => categories.includes(t.category))
      .map((t) =>
        claim(
          t.name,
          `${t.category} dependency or configuration is present. Runtime behavior requires validation.`,
          t.evidence,
        ),
      );
  const push = (title: string, layout: Slide['layout'], claims: Claim[], fallback: string) => {
    const list = claims.length ? claims : [missing('Not established', fallback)];
    const capacity = layout === 'stack' ? 6 : 4;
    const size = Math.ceil(list.length / Math.ceil(list.length / capacity));
    for (let i = 0; i < list.length; i += size)
      slides.push({
        title: i ? `${title} (continued)` : title,
        layout,
        claims: list.slice(i, i + size),
      });
  };
  for (const section of templates[mode])
    switch (section) {
      case 'problem':
        push('The problem to solve', 'split', [narrative.problem, narrative.audience], '');
        break;
      case 'solution':
        push(
          'What the project does',
          'split',
          [narrative.summary, ...narrative.features.slice(0, 1)],
          '',
        );
        break;
      case 'features':
        push(
          offline ? 'Documented capabilities and source observations' : 'Core capabilities',
          'cards',
          narrative.features,
          'No feature-level evidence found in the scanned subset.',
        );
        break;
      case 'difference':
        push(
          'What makes the implementation interesting',
          'comparison',
          narrative.differentiators,
          'Competitive differentiation requires a comparison with alternatives.',
        );
        break;
      case 'architecture':
        slides.push({
          title: 'How the code fits together',
          subtitle: 'Source dependencies and declared components',
          layout: 'diagram',
          diagram: 'architecture',
          claims: [
            claim(
              'Architecture evidence',
              `${repo.edges.length} resolved local imports connect the scanned modules. Arrows show imports, not runtime calls.`,
              repo.edges.slice(0, 12).map((e) => e.evidence),
              repo.edges.length ? 'verified' : 'missing',
            ),
          ],
        });
        break;
      case 'stack':
        push(
          'Technology foundation',
          'stack',
          repo.technologies.map((t) =>
            claim(t.name, `${t.category} dependency or configuration`, t.evidence),
          ),
          'No recognized frameworks were found.',
        );
        break;
      case 'frontend':
        push(
          'Frontend',
          'cards',
          category(['Frontend']),
          'No recognized frontend dependency found.',
        );
        break;
      case 'backend':
        push('Backend', 'cards', category(['Backend']), 'No recognized backend framework found.');
        break;
      case 'database':
        push(
          'Data and persistence',
          'cards',
          [
            ...category(['Database', 'Data access']),
            ...repo.observations
              .filter((o) => o.kind === 'model')
              .slice(0, 4)
              .map((o) => claim(o.name, 'Declared data model', [o.evidence])),
          ],
          'No database configuration or data model established.',
        );
        break;
      case 'apis':
        push(
          'Declared API surface',
          'stack',
          repo.observations
            .filter((o) => o.kind === 'route')
            .slice(0, 12)
            .map((o) =>
              claim(
                o.name,
                'Route declaration in source. Runtime reachability has not been tested.',
                [o.evidence],
              ),
            ),
          'No supported API route declarations found.',
        );
        break;
      case 'workflow':
        slides.push({
          title: offline
            ? 'Source relationships and declared routes'
            : narrative.workflows.length
              ? 'Workflows and data movement'
              : 'Workflow needs confirmation',
          subtitle: offline
            ? 'Static analysis does not establish execution order or user journeys'
            : 'Inferred flows remain distinct from source dependencies',
          layout: 'workflow',
          diagram: 'workflow',
          claims: narrative.workflows.slice(0, 3),
        });
        break;
      case 'integrations':
        push(
          'External integrations',
          'cards',
          category(['Integration', 'Authentication', 'Cloud']),
          'No recognized integrations found.',
        );
        break;
      case 'deployment':
        push(
          'Deployment configuration',
          'stack',
          category(['Deployment', 'Cloud']),
          'Deployment topology is not established by the scanned files.',
        );
        break;
      case 'audience':
        push('Who the product could serve', 'split', [narrative.audience], '');
        break;
      case 'business':
        push(
          'Business model discovery',
          'comparison',
          [
            missing(
              'Commercial model unverified',
              'The repository does not validate pricing, revenue, traction or market size.',
            ),
            claim(
              'Explore willingness to pay',
              'Interview target users before selecting a pricing or delivery model.',
              [],
              'suggested',
            ),
          ],
          '',
        );
        break;
      case 'roadmap':
        push(
          'Possible next steps',
          'timeline',
          narrative.opportunities,
          'The team should define priorities after reviewing the implementation.',
        );
        break;
      case 'demo':
        if (assets.length)
          for (const asset of assets.slice(0, 3))
            slides.push({
              title: 'Product view',
              subtitle: 'Repository or user-supplied image; confirm it matches the current product',
              layout: 'image',
              image: asset,
              claims: [],
            });
        else
          push(
            'Demonstration walkthrough',
            'workflow',
            narrative.features.slice(0, 3),
            'No product screenshots were supplied. Use the source-backed architecture to guide a live demo.',
          );
        break;
      case 'impact':
        push(
          'Impact to validate',
          'comparison',
          [
            narrative.problem,
            missing(
              'Measured impact unavailable',
              'User outcomes and adoption require evidence beyond source code.',
            ),
          ],
          '',
        );
        break;
      case 'metrics':
        slides.push({
          title: 'Repository at a glance',
          subtitle: 'Counts describe the scanned subset only',
          layout: 'metrics',
          claims: [],
          metrics: [
            { label: 'Files scanned', value: repo.files },
            {
              label: 'Route declarations',
              value: repo.observations.filter((o) => o.kind === 'route').length,
            },
            { label: 'Local import links', value: repo.edges.length },
          ],
        });
        break;
      case 'closing':
        push(
          'Questions worth answering',
          'closing',
          narrative.missing.slice(0, 3).map((s, i) => missing(`Open question ${i + 1}`, s)),
          'Review the evidence with the project team.',
        );
        break;
    }
  return slides;
}
