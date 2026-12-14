// Final stage: painting + world.json -> layered, editable SVG (and a PNG).
//
// The painting carries no text at all; everything a reader must be able to trust (borders, cities,
// names, legend) is vector, drawn from the same world.json the painting was conditioned on, so it lines
// up exactly. Layers are named groups, ready to toggle in Inkscape, Illustrator or Figma:
//   art · sea-features · territories · borders · routes · geography-labels · landmarks · nation-labels · cities ·
//   legend · compass · title
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { frameOf, normalize } from '../core/schema.mjs';
import { deriveBorders, polyD, bounds } from '../core/geometry.mjs';
import { makeLandTest } from '../analysis/validate.mjs';
import { resolveStyle } from '../paint/styles.mjs';
import { buildLand, landClipInner } from './sketch.mjs';
import { svgToPng } from './raster.mjs';
import { legendTranslator } from './i18n.mjs';
import {
  esc,
  f2,
  textAttrs,
  textWidth,
  passSymbol,
  volcanoSymbol,
  hatchFor,
  routeStroke,
  seaFeatureSymbol,
  HATCH_PATTERNS,
  SEA_PATTERNS,
} from './svg.mjs';
import { chooseCorners, legend, compass, title } from './furniture.mjs';
import {
  LabelLayout,
  placeCity,
  pathLabeler,
  mountainLabel,
  riverLabel,
  lakeLabel,
  seaLabel,
  nationLabel,
  regionLabel,
  placeLandmark,
  routeLabel,
  seaLineLabel,
} from './labels.mjs';

/**
 * Builds the complete map SVG.
 * @param {object} world  world.json
 * @param {{ artHref?: string|null, theme?: object, styleId?: string }} [options]
 *   artHref: painting URL (data: URI to embed); null draws a flat sea colour instead
 * @returns {{ svg: string, stats: { placed: number, forced: number } }}
 *   stats.forced counts labels that could not find a collision-free position
 */
export function composeMap(world, { artHref, theme: themeOverride, styleId } = {}) {
  const w = normalize(world);
  const frame = frameOf(w);
  const { W, H } = frame;
  const theme = { ...resolveStyle(w, styleId).theme, ...(themeOverride || {}) };
  const t = legendTranslator(w.meta.language, w.meta.legendLabels);
  const landTest = makeLandTest(w);
  const layout = new LabelLayout(W, H);
  const defs = [];

  // ---- political layers ----
  const territories = w.nations
    .map(n => {
      const tint = `<path d="${polyD(n.polygon)}" fill="${n.color}" fill-opacity="${w.meta.tintOpacity ?? 0.18}"/>`;
      const pattern = hatchFor(n.status);
      return pattern ? `${tint}<path d="${polyD(n.polygon)}" fill="url(#${pattern})"/>` : tint;
    })
    .join('');
  const borderLines = [...deriveBorders(w.nations).map(b => b.line), ...w.borders];
  const borders = borderLines
    .map(line => {
      const pts = line.map(p => p.join(',')).join(' ');
      // a pale underlay keeps the dashed line readable on dark and light paint alike
      return `<polyline points="${pts}" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="0.38" stroke-linejoin="round" stroke-linecap="round"/><polyline points="${pts}" fill="none" stroke="#2A2A2A" stroke-width="0.17" stroke-dasharray="0.7 0.42" stroke-linejoin="round" stroke-linecap="round"/>`;
    })
    .join('');
  const seaFeatures = w.seaFeatures.map(s => seaFeatureSymbol(s)).join('');
  const routes = w.routes
    .filter(r => r.path?.length >= 2)
    .map(r => routeStroke(r.kind, r.path.map(p => p.join(',')).join(' ')))
    .join('');

  // ---- furniture first: it claims the emptiest corners before any label is placed ----
  const corners = chooseCorners(W, H, landTest);
  const legendSvg = legend(layout, w, {
    corner: corners.legend,
    theme,
    t,
    hasBorders: borderLines.length > 0,
  });
  const compassSvg = compass(layout, { corner: corners.compass, theme });
  const titleSvg = title(layout, w.meta, { corner: corners.title, theme });

  // ---- reserve point symbols so labels route around them ----
  for (const lake of w.lakes) {
    const rx = (lake.rx ?? 1) + 0.1,
      ry = (lake.ry ?? 0.6) + 0.1;
    layout.reserve({ x0: lake.x - rx, y0: lake.y - ry, x1: lake.x + rx, y1: lake.y + ry });
  }
  for (const v of w.volcanoes)
    layout.reserve({ x0: v.x - 0.6, y0: v.y - 0.7, x1: v.x + 0.6, y1: v.y + 0.6 });
  for (const p of w.passes)
    if (p.name)
      layout.reserve({
        x0: p.x + 0.8,
        y0: p.y - 1.4,
        x1: p.x + 0.9 + textWidth(p.name, 0.72, 0, 0.5),
        y1: p.y - 0.1,
      });
  for (const c of w.cities)
    layout.reserve({ x0: c.x - 0.5, y0: c.y - 0.5, x1: c.x + 0.5, y1: c.y + 0.5 });
  for (const p of w.passes)
    layout.reserve({ x0: p.x - 0.7, y0: p.y - 0.7, x1: p.x + 0.7, y1: p.y + 0.7 });
  for (const l of w.landmarks)
    layout.reserve({ x0: l.x - 0.55, y0: l.y - 0.6, x1: l.x + 0.55, y1: l.y + 0.55 });

  // ---- labels, in priority order ----
  const byCapitalFirst = (a, b) => (b.capital ? 1 : 0) - (a.capital ? 1 : 0);
  const cities = [...w.cities].sort(byCapitalFirst).map(c => placeCity(layout, c));
  const landmarks = w.landmarks.map(l => placeLandmark(layout, l));

  const geography = [];
  const onPath = pathLabeler(layout, defs);
  for (const m of w.mountains) if (m.name) geography.push(mountainLabel(onPath, m, theme));
  for (const r of w.rivers) if (r.name) geography.push(riverLabel(onPath, r, theme));
  for (const l of w.lakes) if (l.name) geography.push(lakeLabel(layout, l, theme));
  for (const s of w.seas) geography.push(seaLabel(layout, s, theme, landTest));
  for (const r of w.routes)
    if (r.name && r.path?.length >= 2) geography.push(routeLabel(onPath, r, theme));
  for (const s of w.seaFeatures) {
    if (!s.name) continue;
    if (s.path) geography.push(seaLineLabel(onPath, s, theme));
    else {
      // a reef or a shoal is named beside its largest piece, like a lake
      const piece = [...s.polygons].sort((a, b) => b.length - a.length)[0];
      const b = bounds(piece);
      const at = {
        name: s.name,
        x: (b.x0 + b.x1) / 2,
        y: (b.y0 + b.y1) / 2,
        rx: (b.x1 - b.x0) / 2,
        ry: (b.y1 - b.y0) / 2,
      };
      geography.push(
        lakeLabel(layout, at, { ...theme, river: theme.sea }).replace(
          'rgba(255,255,255,0.7)',
          'rgba(11,30,46,0.45)',
        ),
      );
    }
  }

  const largestFirst = (a, b) => b.polygon.length - a.polygon.length; // more vertices ~ larger nation
  // a city-state is named by its city label alone (cartographic convention, and its territory is tiny)
  const isCityState = n => w.cities.some(c => c.nation === n.id && c.name === n.name);
  const nations = [...w.nations]
    .filter(n => !isCityState(n))
    .sort(largestFirst)
    .map(n => nationLabel(layout, n, theme, landTest))
    .filter(Boolean);

  for (const r of w.regions) geography.push(regionLabel(layout, r, theme));
  for (const v of w.volcanoes) geography.push(volcanoSymbol(v.x, v.y));
  for (const p of w.passes) {
    geography.push(passSymbol(p.x, p.y));
    if (p.name)
      geography.push(
        `<text x="${f2(p.x + 0.9)}" y="${f2(p.y - 0.6)}" ${textAttrs(0.72, { fill: theme.land, halo: theme.landHalo, italic: true })}>${esc(p.name)}</text>`,
      );
  }

  // ---- assemble ----
  const art = artHref
    ? `<image id="art-img" href="${artHref}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none"/>`
    : `<rect id="art-placeholder" width="${W}" height="${H}" fill="#2d5b7e"/>`;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${frame.PW * 2}" height="${frame.PH * 2}" viewBox="0 0 ${W} ${H}">
<title>${esc(w.meta.title)}</title>
<defs>
<clipPath id="landclip">${landClipInner(buildLand(w))}</clipPath>
<filter id="shadow" x="-20%" y="-50%" width="140%" height="200%"><feDropShadow dx="0" dy="0.05" stdDeviation="0.12" flood-color="${theme.seaShadow}" flood-opacity="0.75"/></filter>
${HATCH_PATTERNS.join('\n')}
${seaFeatures ? SEA_PATTERNS.join('\n') + '\n' : ''}${defs.join('\n')}
</defs>
<g id="art">${art}</g>
${seaFeatures ? `<g id="sea-features">${seaFeatures}</g>\n` : ''}<g id="territories" clip-path="url(#landclip)">${territories}</g>
<g id="borders" clip-path="url(#landclip)">${borders}</g>
<g id="routes">${routes}</g>
<g id="geography-labels">${geography.join('\n')}</g>
<g id="landmarks">${landmarks.join('\n')}</g>
<g id="nation-labels">${nations.join('\n')}</g>
<g id="cities">${cities.join('\n')}</g>
${legendSvg}
${compassSvg}
${titleSvg}
<rect x="0.15" y="0.15" width="${W - 0.3}" height="${f2(H - 0.3)}" fill="none" stroke="${theme.panel}" stroke-opacity="0.55" stroke-width="0.12"/>
</svg>`;
  return { svg, stats: layout.stats };
}

/** @returns {string} the map SVG (see composeMap). */
export const composeSvg = (world, options) => composeMap(world, options).svg;

/**
 * Writes final/map.svg (painting embedded by default), final/map.png and final/map-overlay-only.svg
 * (labels and borders on a transparent background, for compositing elsewhere).
 */
export function compose(project, { pngWidth = 3840, embed = true, styleId } = {}) {
  const world = project.world(),
    artPath = project.bestArt(),
    outDir = project.file('final');
  mkdirSync(outDir, { recursive: true });
  const style = styleId || project.state().style;
  let artHref = null;
  if (artPath)
    artHref = embed
      ? 'data:image/png;base64,' + readFileSync(artPath).toString('base64')
      : '../art/' + artPath.split(/[\\/]/).pop();

  const { svg, stats } = composeMap(world, { artHref, styleId: style });
  const overlay = composeSvg(world, { artHref: null, styleId: style }).replace(
    /<g id="art">.*?<\/g>/,
    '<g id="art"></g>',
  );
  const files = {
    svg: resolve(outDir, 'map.svg'),
    png: resolve(outDir, 'map.png'),
    overlay: resolve(outDir, 'map-overlay-only.svg'),
  };
  writeFileSync(files.svg, svg);
  writeFileSync(files.overlay, overlay);
  svgToPng(svg, files.png, { width: pngWidth });
  return { ...files, art: artPath, stats };
}
