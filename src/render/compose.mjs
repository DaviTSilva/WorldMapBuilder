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
import { deriveBorders, polyD, bounds, pointInPoly, distToPolyline } from '../core/geometry.mjs';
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
import { placeFurniture } from './furniture.mjs';
import { mapSymbolsLayer, riversSvg, lakeShape } from './symbols.mjs';
import { compositionQA, impliedBiomes, biomeAt } from './qa.mjs';
import { readImageGrid } from '../analysis/base-image.mjs';
import { regionAreas, polygonArea } from './areas.mjs';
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
export function composeMap(world, { artHref, theme: themeOverride, styleId, symbols = true } = {}) {
  const w = capitalized(normalize(world));
  const frame = frameOf(w);
  const { W, H } = frame;
  const theme = { ...resolveStyle(w, styleId).theme, ...(themeOverride || {}) };
  const t = legendTranslator(w.meta.language, w.meta.legendLabels);
  const landTest = makeLandTest(w);
  const layout = new LabelLayout(W, H);
  const defs = [];
  // a city-state is named by its city label alone (cartographic convention, and its territory is tiny)
  const isCityState = n => w.cities.some(c => c.nation === n.id && c.name === n.name);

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

  // ---- furniture first: each piece takes the spot where it covers the least ----
  const { legendSvg, compassSvg, titleSvg, scaleSvg } = placeFurniture(layout, w, {
    theme,
    t,
    hasBorders: borderLines.length > 0,
    landTest,
    symbols,
  });

  // ---- lines area labels keep clear of ----
  for (const line of borderLines) layout.addLine(line, 'border');
  for (const s of w.seaFeatures) if (s.type === 'current') layout.addLine(s.path, 'current');
  for (const r of w.routes) layout.addLine(r.path, 'route');
  for (const r of w.rivers) if (r.name) layout.addLine(r.path, 'river');

  // ---- reserve point symbols so labels route around them ----
  for (const lake of w.lakes) {
    const rx = (lake.rx ?? 1) + 0.1,
      ry = (lake.ry ?? 0.6) + 0.1;
    // a town built on the lake may be named over its own water
    const holds = p => ((p.x - lake.x) / rx) ** 2 + ((p.y - lake.y) / ry) ** 2 <= 1;
    layout.reserve({ x0: lake.x - rx, y0: lake.y - ry, x1: lake.x + rx, y1: lake.y + ry, holds });
  }
  // a reef or a shoal is a pattern on the water: a sea name written over its dots reads as its name
  for (const s of w.seaFeatures)
    if (!s.path) for (const piece of s.polygons ?? []) layout.reserve({ ...bounds(piece) });
  for (const v of w.volcanoes)
    layout.reserve({ x0: v.x - 0.6, y0: v.y - 0.7, x1: v.x + 0.6, y1: v.y + 0.6 }, 'symbol');
  // a lone peak's one great glyph (see mountainGlyphs): names go round it, not over it
  for (const h of w.hills)
    if (h.peak) {
      const g = Math.min(4, 0.8 + (h.height ?? 1) * 2.2);
      layout.reserve(
        { x0: h.x - g * 0.45, y0: h.y + 0.4 - g * 0.9, x1: h.x + g * 0.45, y1: h.y + 0.4 },
        'symbol',
      );
    }
  for (const p of w.passes)
    if (p.name)
      layout.reserve(
        {
          x0: p.x + 0.8,
          y0: p.y - 1.4,
          x1: p.x + 0.9 + textWidth(p.name, 0.72, 0, 0.5),
          y1: p.y - 0.1,
        },
        true,
      );
  for (const c of w.cities)
    layout.reserve({ x0: c.x - 0.5, y0: c.y - 0.5, x1: c.x + 0.5, y1: c.y + 0.5 }, 'symbol');
  for (const p of w.passes)
    layout.reserve({ x0: p.x - 0.7, y0: p.y - 0.7, x1: p.x + 0.7, y1: p.y + 0.7 }, 'symbol');
  for (const l of w.landmarks)
    layout.reserve({ x0: l.x - 0.55, y0: l.y - 0.6, x1: l.x + 0.55, y1: l.y + 0.55 }, 'symbol');

  // ---- labels, in priority order ----
  const byCapitalFirst = (a, b) => (b.capital ? 1 : 0) - (a.capital ? 1 : 0);
  const cities = [...w.cities].sort(byCapitalFirst).map(c => placeCity(layout, c));
  // a lone peak is a landmark of the whole map (the "Lonely Mountain"): named before the places on it
  const peakNames = w.hills
    .filter(
      h =>
        h.peak &&
        h.name &&
        landTest.inLand([h.x, h.y]) &&
        // a place of the same name (the hill a village is named after) already writes it
        ![...w.cities, ...w.landmarks].some(p => nameKey(p.name) === nameKey(h.name)),
    )
    .map(h =>
      lakeLabel(layout, { ...h, rx: 1.3, ry: 0.4 }, theme, {
        kind: 'hill',
        fill: theme.relief,
        halo: theme.reliefHalo,
        // as tall as the peak: a great lone mountain is named like a range
        size: Math.min(1.15, 0.75 + 0.35 * (h.height ?? 1)),
      }),
    );
  const landmarks = w.landmarks.map(l => placeLandmark(layout, l));

  const geography = [];
  const onPath = pathLabeler(layout, defs);
  // A name is written once. An area or a place (nation, region, sea, lake, city, landmark, reef) keeps
  // its name; a range, river, route or current with the same name stays unlabelled, and so does the
  // second line feature with a name already written.
  const written = new Set(
    [
      ...w.nations.filter(n => !isCityState(n)),
      ...w.regions,
      ...w.seas,
      ...w.lakes,
      ...w.cities,
      ...w.landmarks,
      ...w.seaFeatures.filter(s => !s.path),
    ]
      .map(x => nameKey(x.name))
      .filter(Boolean),
  );
  const firstTime = name => {
    const key = nameKey(name);
    if (!key || written.has(key)) return false;
    written.add(key);
    return true;
  };
  for (const m of w.mountains)
    if (firstTime(m.name)) geography.push(mountainLabel(onPath, m, theme));
  for (const r of w.rivers) if (firstTime(r.name)) geography.push(riverLabel(onPath, r, theme));
  for (const l of w.lakes) if (l.name) geography.push(lakeLabel(layout, l, theme));
  // a named hill is named beside it, like a lake, in the colour of the relief names
  geography.push(...peakNames);
  for (const h of w.hills)
    if (!h.peak && landTest.inLand([h.x, h.y]) && firstTime(h.name))
      geography.push(
        lakeLabel(layout, h, theme, { kind: 'hill', fill: theme.relief, halo: theme.reliefHalo }),
      );
  // a sea label that repeats the name of a reef or shoal gives way to the name beside the shoal itself
  const shoalNames = new Set(w.seaFeatures.filter(s => !s.path).map(s => nameKey(s.name)));
  for (const s of w.seas)
    if (!shoalNames.has(nameKey(s.name))) geography.push(seaLabel(layout, s, theme, landTest));
  for (const s of w.seaFeatures) {
    if (!s.name) continue;
    if (s.path) {
      if (firstTime(s.name)) geography.push(seaLineLabel(onPath, s, theme));
    } else {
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
  const nations = [...w.nations]
    .filter(n => !isCityState(n))
    .sort(largestFirst)
    .map(n => nationLabel(layout, n, theme, landTest))
    .filter(Boolean);

  // a region whose name says what grows there ("... Forest", "... Desert") is named over that biome
  const offBiome = (name, boxes) => {
    const wanted = impliedBiomes(name);
    if (!wanted || !w.biomes.length) return 0;
    const centres =
      boxes.length > 1
        ? boxes
        : [0.2, 0.5, 0.8].map(f => ({
            x0: boxes[0].x0 + (boxes[0].x1 - boxes[0].x0) * f,
            x1: boxes[0].x0 + (boxes[0].x1 - boxes[0].x0) * f,
            y0: boxes[0].y0,
            y1: boxes[0].y1,
          }));
    return (
      centres.filter(b => !wanted.includes(biomeAt(w, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2])))
        .length * 6
    );
  };
  // each region's name as large as its area, the largest first
  const areas = regionAreas(w.regions, p => landTest.inLand(p), W, H, {
    features: w.terrain?.features ?? [],
    biomeOf: w.biomes.length ? p => biomeAt(w, p) : null,
    impliedBiomes,
  });
  const byArea = w.regions.map((r, i) => [r, areas[i]]).sort((a, b) => b[1].area - a[1].area);
  // under the nations' names on a political map
  const maxSize = nations.length ? 1.5 : 1.9;
  for (const [r, area] of byArea)
    geography.push(
      regionLabel(layout, r, theme, {
        penalty: (_, boxes) => offBiome(r.name, boxes),
        area,
        defs,
        maxSize,
      }),
    );
  // a named island no nation covers (an uninhabited island, a map without states) is named like a
  // region, unless a region, sea or place already carries that name
  for (const land of w.land) {
    if (!land.name || land.polygon?.length < 3) continue;
    // land running off two sides of the frame is a continent cut by the map, not an island: the
    // map does not name it across everything (its regions name its parts)
    if (edgesTouched(land.polygon, W, H) >= 2) continue;
    const at = interiorPoint(land.polygon);
    if (w.nations.some(n => n.polygon?.length >= 3 && pointInPoly(at, n.polygon))) continue;
    if (firstTime(land.name)) {
      // the island's name stays on the island
      const offIsland = (_, boxes) =>
        boxes
          .flatMap(box => [
            [box.x0, box.y0],
            [box.x1, box.y0],
            [box.x0, box.y1],
            [box.x1, box.y1],
          ])
          .filter(p => !pointInPoly(p, land.polygon)).length * 6;
      geography.push(
        regionLabel(layout, { name: land.name, x: at[0], y: at[1] }, theme, {
          penalty: offIsland,
          area: polygonArea(land.polygon, W, H),
          defs,
        }),
      );
    }
  }
  // route names last: a road's name can go anywhere along it, an area's name only over its area
  for (const r of w.routes)
    if (r.path?.length >= 2 && firstTime(r.name)) geography.push(routeLabel(onPath, r, theme));
  // with the vector layer the volcano is an illustrated cone with a glowing crater: no second marker
  if (!symbols) for (const v of w.volcanoes) geography.push(volcanoSymbol(v.x, v.y));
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
${furnitureHoles(layout.stats.furniture, W, H, landClipInner(buildLand(w)))}
</defs>
<g id="art">${art}</g>
${seaFeatures ? `<g id="sea-features" mask="url(#seaholes)">${seaFeatures}</g>\n` : ''}${symbols ? mapSymbolsLayer(w, buildLand(w), landClipInner(buildLand(w))) : ''}${lakeHoles(w)}<g id="territories" clip-path="url(#landclip)"${w.lakes.length ? ' mask="url(#lakeholes)"' : ''}>${territories}</g>
<g id="borders" clip-path="url(#landclip)">${borders}</g>
<g id="routes" mask="url(#furnitureholes)">${routes}</g>
${labelLayers(w, { geography, landmarks, nations, cities }, symbols)}
${legendSvg}
${compassSvg}
${scaleSvg}${titleSvg}
${neatline(W, H, theme)}
</svg>`;
  return { svg, stats: layout.stats };
}

/**
 * The map's frame, as on an engraved map: a heavy outer rule, a band of alternating dark and light
 * segments (the graduated border of old charts) and a fine inner rule. It stays inside the 0.4-unit
 * margin labels keep from the edge.
 */
export function neatline(W, H, theme) {
  const ink = theme.ink ?? '#2b2418',
    paper = theme.paper ?? '#efe6cf';
  const rect = (inset, attrs) =>
    `<rect x="${f2(inset)}" y="${f2(inset)}" width="${f2(W - 2 * inset)}" height="${f2(H - 2 * inset)}" fill="none" ${attrs}/>`;
  return (
    `<g id="neatline">` +
    rect(0.23, `stroke="${paper}" stroke-width="0.18"`) +
    rect(0.23, `stroke="${ink}" stroke-width="0.18" stroke-dasharray="2 2"`) +
    rect(0.08, `stroke="${ink}" stroke-width="0.14"`) +
    rect(0.35, `stroke="${ink}" stroke-width="0.04"`) +
    `</g>`
  );
}

/** Territory fills and hatches stop at lake shores: a mask with the lakes cut out. */
function lakeHoles(w) {
  if (!w.lakes.length) return '';
  const { W, H } = frameOf(w);
  const holes = w.lakes
    .map(
      l =>
        `<path d="M${lakeShape(l, l.salt ? 1.4 : 1, l.salt ? 99 : 0)
          .map(p => `${f2(p[0])},${f2(p[1])}`)
          .join('L')}Z" fill="#000"/>`,
    )
    .join('');
  return `<mask id="lakeholes" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${holes}</mask>\n`;
}

/**
 * Labels in two passes: every halo first, then every letter. With symbols on, the rivers are drawn
 * again between the two, masked to the halos and faint: the river stays traceable under a name, but
 * the halo still separates the letters from it (a full-strength river there crossed the letters).
 */
function labelLayers(w, { geography, landmarks, nations, cities }, symbols) {
  const groups = { 'geography-labels': geography, landmarks, 'nation-labels': nations, cities };
  const all = Object.values(groups).flat().join('\n');
  // a name set on a curve sits in a scaled group: keep the group with its text
  const texts =
    all.match(/<g transform="[^"]*"><text[\s\S]*?<\/text><\/g>|<text[\s\S]*?<\/text>/g) ?? [];
  const haloed = texts.filter(t => /<text[^>]*paint-order="stroke"/.test(t));
  const halo = haloed.map(t => t.replace(/(<text[^>]*?) fill="[^"]*"/, '$1 fill="none"')).join('');
  const noHalo = markup =>
    markup.replace(/<text[^>]*>/g, tag =>
      tag.replace(
        / stroke="[^"]*" stroke-width="[^"]*" stroke-linejoin="round" paint-order="stroke"/,
        '',
      ),
    );
  const river =
    symbols && haloed.length
      ? `<mask id="halomask"><g fill="#fff">${haloed
          .map(t =>
            t
              .replace(/(<text[^>]*?) fill="[^"]*"/, '$1 fill="#fff"')
              .replace(/(<text[^>]*?) stroke="[^"]*"/, '$1 stroke="#fff"'),
          )
          .join(
            '',
          )}</g></mask><g id="rivers-over-halos" opacity="0.3" mask="url(#halomask)" clip-path="url(#landclip)">${riversSvg(w)}</g>\n`
      : '';
  return (
    `<g id="label-halos">${halo}</g>\n${river}` +
    Object.entries(groups)
      .map(([id, items]) => `<g id="${id}">${noHalo(items.join('\n'))}</g>`)
      .join('\n')
  );
}

/**
 * Routes and currents stop at the legend, title and compass instead of running through their text;
 * sea features (currents, reefs, shoals, trenches) also stop at the coast: never drawn over land.
 */
function furnitureHoles(furniture, W, H, land) {
  const holes = furniture
    .map(
      ({ box: b }) =>
        `<rect x="${f2(b.x0)}" y="${f2(b.y0)}" width="${f2(b.x1 - b.x0)}" height="${f2(b.y1 - b.y0)}" fill="#000"/>`,
    )
    .join('');
  const mask = (id, extra = '') =>
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${holes}${extra}</mask>`;
  return mask('furnitureholes') + mask('seaholes', `<g fill="#000">${land}</g>`);
}

/**
 * Names compared for de-duplication: case, accents, surrounding spaces and a leading article do not
 * count ("O Ermo" and "Ermo" are one name).
 */
const nameKey = name =>
  String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(ARTICLE, '');
const ARTICLE = /^(the|o|a|os|as|el|la|los|las|le|les|l'|il|lo|gli|der|die|das)\s+/;

/** How many sides of the frame a polygon reaches (within half a unit). */
function edgesTouched(polygon, W, H) {
  const b = bounds(polygon);
  return [b.x0 <= 0.5, b.y0 <= 0.5, b.x1 >= W - 0.5, b.y1 >= H - 0.5].filter(Boolean).length;
}

/**
 * The world with every name starting with a capital, as names on a map do ("vau" is written
 * "Vau"), and the names of places the model proposed (co-creation: `proposal: true`, not in the
 * story) marked with an asterisk, which the legend explains; the world itself is not changed.
 */
function capitalized(w) {
  const cap = name =>
    typeof name === 'string' && name ? name[0].toLocaleUpperCase() + name.slice(1) : name;
  const mark = x => (x.proposal === true && x.name ? { ...x, name: `${cap(x.name)}*` } : null);
  const out = { ...w };
  for (const key of [
    'cities',
    'landmarks',
    'routes',
    'rivers',
    'mountains',
    'lakes',
    'regions',
    'seas',
    'passes',
    'hills',
    'seaFeatures',
    'land',
  ])
    out[key] = (w[key] ?? []).map(x => (x?.name ? (mark(x) ?? { ...x, name: cap(x.name) }) : x));
  return out;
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
    qaFile: resolve(outDir, 'qa.json'),
  };
  writeFileSync(files.svg, svg);
  writeFileSync(files.overlay, overlay);
  svgToPng(svg, files.png, { width: pngWidth });
  const grid = artPath ? readImageGrid(artPath, frameOf(world), 400) : undefined;
  const qa = compositionQA(world, stats, { grid, vectorWater: true });
  writeFileSync(files.qaFile, JSON.stringify(qa, null, 2) + '\n');
  return { ...files, art: artPath, stats, qa };
}

/** The point of a polygon farthest from its outline, on a coarse grid: where its name reads best. */
function interiorPoint(polygon) {
  const b = bounds(polygon),
    step = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 24;
  let best = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2],
    bestDist = -1;
  for (let y = b.y0 + step / 2; y < b.y1; y += step)
    for (let x = b.x0 + step / 2; x < b.x1; x += step) {
      if (!pointInPoly([x, y], polygon)) continue;
      const d = distToPolyline([x, y], polygon, true);
      if (d > bestDist) [best, bestDist] = [[x, y], d];
    }
  return best;
}
