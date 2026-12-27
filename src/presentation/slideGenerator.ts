import fs from 'node:fs/promises';
import PptxGenJS from '../vendor/pptxgenjs.js';
import sharp from 'sharp';
import type { Claim, RepositoryAnalysis, Slide } from '../types.js';
import type { Theme } from './themes/index.js';
import { sanitize } from '../utils/security.js';
// PptxGenJS exposes a CJS-compatible constructor in both distributions.
const Pptx = PptxGenJS as unknown as typeof import('pptxgenjs').default;
const W = 13.333333,
  H = 7.5;
function shorten(s: string, max: number): string {
  const clean = sanitize(s).replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : clean.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
}
export async function generatePresentation(
  slides: Slide[],
  repo: RepositoryAnalysis,
  theme: Theme,
  diagrams: Record<string, string>,
  file: string,
): Promise<void> {
  const pptx = new Pptx();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'PRISM';
  pptx.subject = 'Evidence-backed repository analysis';
  pptx.title = `${repo.name} — PRISM`;
  pptx.company = 'PRISM';
  pptx.theme = { headFontFace: theme.font, bodyFontFace: theme.font };
  pptx.defineSlideMaster({
    title: 'PRISM_BODY',
    background: { color: theme.background },
    objects: [
      {
        text: {
          text: 'PRISM',
          options: {
            x: 0.58,
            y: 7.05,
            w: 1,
            h: 0.18,
            fontFace: theme.font,
            fontSize: 9,
            bold: true,
            color: theme.muted,
            margin: 0,
          },
        },
      },
    ],
    slideNumber: {
      x: 12.05,
      y: 7.03,
      w: 0.7,
      h: 0.2,
      fontSize: 9,
      color: theme.muted,
      align: 'right',
      margin: 0,
    },
  });
  const evidence = new Map(repo.evidence.map((e) => [e.id, e]));
  for (const [index, plan] of slides.entries()) {
    const slide = pptx.addSlide(plan.layout === 'title' ? undefined : 'PRISM_BODY');
    slide.background = { color: theme.background };
    const text = (
      value: string,
      x: number,
      y: number,
      w: number,
      h: number,
      size = 20,
      color = theme.foreground,
      bold = false,
      role?: string,
    ) => {
      if (x < 0 || y < 0 || x + w > W + 0.01 || y + h > H + 0.01)
        throw new Error(`Layout overflow on slide ${index + 1}.`);
      slide.addText(value, {
        x,
        y,
        w,
        h,
        fontFace: theme.font,
        fontSize: size,
        color,
        bold,
        margin: 0,
        breakLine: false,
        valign: 'top',
        fit: 'shrink',
        ...(role ? { objectName: role } : {}),
      });
    };
    const rect = (x: number, y: number, w: number, h: number, fill = theme.surface) =>
      slide.addShape(pptx.ShapeType.rect, {
        x,
        y,
        w,
        h,
        line: { color: fill, transparency: 100 },
        fill: { color: fill },
      });
    const status = (claim: Claim, x: number, y: number, w: number) =>
      text(
        (
          {
            verified: 'SOURCE OBSERVATION',
            inferred: 'INFERRED',
            missing: 'NOT ESTABLISHED',
            suggested: 'POSSIBLE NEXT STEP',
          } as const
        )[claim.status],
        x,
        y,
        w,
        0.22,
        10,
        claim.status === 'missing' ? theme.muted : theme.accent,
        true,
      );
    const block = (c: Claim, x: number, y: number, w: number, h: number) => {
      status(c, x, y, w);
      text(
        shorten(c.title, 65).replace(/\.$/, ''),
        x,
        y + 0.38,
        w,
        0.68,
        22,
        theme.foreground,
        true,
        'Panel heading',
      );
      text(shorten(c.description, 230), x, y + 1.17, w, h - 1.17, 17, theme.muted);
    };
    const notes = plan.claims
      .map(
        (c) =>
          `${c.status.toUpperCase()}: ${c.title}\n${c.description}\nConfidence: ${c.confidence}\n${c.evidence
            .map((id) => {
              const e = evidence.get(id);
              return e ? `${e.path}:${e.line}-${e.endLine}\n${e.excerpt}` : id;
            })
            .join('\n')}`,
      )
      .join('\n\n');
    slide.addNotes(
      `PRISM — Code in. Story out.\nStatic declarations do not establish runtime behavior.\n\n${notes}${plan.image ? '\nImage: ' + plan.image : ''}`,
    );
    if (plan.layout === 'title') {
      text('PRISM  /  CODE IN. STORY OUT.', 0.7, 0.65, 8, 0.3, 11, theme.accent, true);
      text(shorten(plan.title, 65), 0.7, 2.05, 8.4, 1.65, 48, theme.foreground, true, 'Title');
      text(plan.subtitle ?? '', 0.74, 4.08, 7.8, 0.5, 24, theme.muted, false, 'Subtitle');
      text(
        shorten(
          plan.claims[0]?.description ??
            'A source-backed view of the product and its implementation',
          230,
        ),
        0.74,
        5.65,
        7.4,
        1.05,
        17,
        theme.muted,
      );
      // Editable prism geometry, deliberately restrained and independent of product claims.
      slide.addShape(pptx.ShapeType.triangle, {
        x: 10,
        y: 2.3,
        w: 2.5,
        h: 2.7,
        rotate: 18,
        line: { color: theme.accent, width: 2 },
        fill: { color: theme.accent, transparency: 90 },
      });
      slide.addShape(pptx.ShapeType.triangle, {
        x: 9.7,
        y: 2.65,
        w: 2.5,
        h: 2.7,
        rotate: 18,
        line: { color: theme.secondary, width: 1 },
        fill: { color: theme.secondary, transparency: 100 },
      });
      continue;
    }
    text(
      shorten(plan.title, 73).replace(/\.$/, ''),
      0.65,
      0.65,
      12.05,
      0.62,
      30,
      theme.foreground,
      true,
      'Title',
    );
    if (plan.subtitle)
      text(
        shorten(plan.subtitle, 125).replace(/\.$/, ''),
        0.66,
        1.42,
        11.8,
        0.55,
        16,
        theme.muted,
        false,
        'Subtitle',
      );
    const y = 2.2;
    if (plan.layout === 'diagram' || (plan.layout === 'workflow' && plan.diagram)) {
      const svg = diagrams[plan.diagram ?? 'architecture'];
      if (svg) {
        const metadata = await sharp(svg).metadata();
        const targetW = plan.layout === 'workflow' ? 7.9 : 12;
        const targetH = 4.3;
        const aspect = (metadata.width ?? 1200) / (metadata.height ?? 500);
        const w = Math.min(targetW, targetH * aspect),
          h = w / aspect;
        // PptxGenJS includes the SVG, retaining sharpness in Office. A PNG is also
        // placed underneath for renderers that ignore Office's SVG extension.
        const x = 0.65 + (targetW - w) / 2;
        const yy = y + (targetH - h) / 2;
        slide.addImage({ path: svg.replace(/\.svg$/, '.png'), x, y: yy, w, h });
        slide.addImage({
          data: 'image/svg+xml;base64,' + (await fs.readFile(svg)).toString('base64'),
          x,
          y: yy,
          w,
          h,
        });
      }
      if (plan.layout === 'workflow')
        for (const [i, c] of plan.claims.slice(0, 3).entries()) {
          text(shorten(c.title, 40), 9, 2.2 + i * 1.4, 3.5, 0.4, 17, theme.foreground, true);
          text(shorten(c.description, 125), 9, 2.67 + i * 1.4, 3.5, 0.85, 13, theme.muted);
        }
      else
        text(
          'Arrows represent resolved source imports. Unconnected items are declared components.',
          0.7,
          6.6,
          11.8,
          0.28,
          11,
          theme.muted,
        );
    } else if (plan.layout === 'image' && plan.image) {
      const data = await sharp(plan.image, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize({ width: 2000, height: 1100, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer();
      const metadata = await sharp(data).metadata();
      const ratio = metadata.width! / metadata.height!;
      const w = Math.min(11.9, 4.55 * ratio),
        h = w / ratio;
      slide.addImage({
        data: 'image/png;base64,' + data.toString('base64'),
        x: (W - w) / 2,
        y: 2.1 + (4.55 - h) / 2,
        w,
        h,
      });
    } else if (plan.layout === 'metrics') {
      for (const [i, m] of (plan.metrics ?? []).entries()) {
        const x = 0.7 + i * 4.15;
        text(m.value.toLocaleString('en-US'), x, 2.9, 3.6, 1.3, 64, theme.accent, true);
        text(m.label, x, 4.55, 3.6, 0.8, 21, theme.muted);
      }
    } else if (plan.layout === 'stack') {
      const gap = Math.min(1.05, 4.3 / Math.max(plan.claims.length, 1));
      for (const [i, c] of plan.claims.entries()) {
        const yy = 2.25 + i * gap;
        rect(0.7, yy + 0.03, 0.05, 0.55, theme.accent);
        text(
          shorten(c.title, 46),
          0.95,
          yy,
          4.1,
          0.64,
          21,
          theme.foreground,
          true,
          'Panel heading',
        );
        text(shorten(c.description, 160), 5.5, yy + 0.03, 7.1, 0.64, 16, theme.muted);
      }
    } else if (plan.layout === 'timeline') {
      const count = plan.claims.length;
      const width = 11.8 / Math.max(count, 1);
      slide.addShape(pptx.ShapeType.line, {
        x: 0.9,
        y: 2.65,
        w: 10.9,
        h: 0,
        line: { color: theme.line, width: 2 },
      });
      for (const [i, c] of plan.claims.entries()) {
        const x = 0.7 + i * width;
        rect(x, 2.46, 0.38, 0.38, theme.accent);
        text(`0${i + 1}`, x, 3.05, width - 0.3, 0.4, 14, theme.accent, true);
        block(c, x, 3.6, width - 0.35, 2.7);
      }
    } else if (plan.layout === 'cards' && plan.claims.length > 2) {
      for (const [i, c] of plan.claims.entries()) {
        const x = 0.7 + (i % 2) * 6.15;
        const yy = 2.18 + Math.floor(i / 2) * 2.27;
        rect(x, yy, 5.8, 2.04);
        status(c, x + 0.25, yy + 0.2, 5.3);
        text(
          shorten(c.title, 55),
          x + 0.25,
          yy + 0.55,
          5.3,
          0.5,
          21,
          theme.foreground,
          true,
          'Panel heading',
        );
        text(shorten(c.description, 170), x + 0.25, yy + 1.17, 5.3, 0.68, 15, theme.muted);
      }
    } else {
      const count = Math.max(plan.claims.length, 1);
      const columns = Math.min(2, count);
      for (const [i, c] of plan.claims.entries()) {
        const x = 0.7 + (i % columns) * 6.15,
          yy = y + Math.floor(i / columns) * 2.25;
        if (count > 2) {
          status(c, x, yy, 5.7);
          text(
            shorten(c.title, 60),
            x,
            yy + 0.37,
            5.7,
            0.6,
            21,
            theme.foreground,
            true,
            'Panel heading',
          );
          text(shorten(c.description, 190), x, yy + 1.08, 5.7, 0.92, 16, theme.muted);
        } else {
          rect(x, 2.15, 0.55, 0.05, theme.accent);
          block(c, x, 2.6, columns === 1 ? 10.5 : 5.6, 3.65);
        }
      }
    }
    const cited = plan.claims
      .flatMap((c) => c.evidence)
      .map((id) => evidence.get(id))
      .filter(Boolean);
    if (cited.length)
      text(
        `Source: ${[...new Set(cited.map((e) => `${e!.path}:${e!.line}`))].slice(0, 3).join(', ')}${cited.length > 3 ? ' (full evidence in notes)' : ''}`,
        1.55,
        7.02,
        10.1,
        0.24,
        9,
        theme.muted,
      );
  }
  await pptx.writeFile({ fileName: file, compression: true });
}
