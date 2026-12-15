// Composition QA: what a reader would see wrong on the finished map, measured.
//
// The shape metrics (analysis/shape.mjs) measure the world; nothing measured the composed map, so a map
// could pass every metric with broken river names and the legend over a named sea. This module reads
// the label layout that composeMap() recorded (layout.stats: every label's boxes and line, the
// furniture boxes) together with the world, and counts:
//
//   broken        text on a path that bends more than LABEL_BEND under the name
//   duplicates    the same name written twice
//   underFurniture a label under the legend, compass or title
//   overlapping   a label on top of another label
//   omitted       a name left out because it could only be written over other text or a symbol
//   crossed       a border, current or route through a nation, sea or region name
//   routeEnds     a route that stops short of (or overshoots) the place it links: > 0.3 units
//   regionBiome   a region name outside the biome its name implies ("... Forest" over desert)
//   invisible     a named lake that the painting does not show as water (needs the painting)
//
// `wmb compose` prints the report and writes final/qa.json.
import { pointInPoly, dist, polylineHitsBox } from '../core/geometry.mjs';
import { frameOf, normalize } from '../core/schema.mjs';
import { deriveBorders } from '../core/geometry.mjs';
import { LABEL_BEND } from './labels.mjs';
import { makeLandTest } from '../analysis/validate.mjs';

/** The checks, in report order, with a short description for the printed report. */
export const QA_CHECKS = {
  broken: 'labels bent past the limit',
  duplicates: 'names written twice',
  underFurniture: 'labels under the legend, compass or title',
  overlapping: 'labels on top of another label',
  omitted: 'names left out (no spot clear of other text)',
  crossed: 'lines through a nation, sea or region name',
  routeEnds: 'route ends more than 0.3 u from a place',
  regionBiome: 'region names outside their biome',
  invisible: 'named lakes not visible in the painting',
};

/** How far a route's end may be from the city or landmark it links. */
export const ROUTE_END_TOLERANCE = 0.3;

const overlaps = (a, b, inset = 0) =>
  a.x0 + inset < b.x1 - inset &&
  a.x1 - inset > b.x0 + inset &&
  a.y0 + inset < b.y1 - inset &&
  a.y1 - inset > b.y0 + inset;

const normalizeName = s =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();

/**
 * Words in a region's name that say what grows there, in the legend languages, and the biomes that
 * agree with each. A name with none of them is not checked.
 */
export const NAME_BIOMES = [
  {
    words:
      /\b(forest|woods?|jungle|rainforest|floresta|mata|selva|bosque|foret|wald|foresta|giungla)\b/,
    biomes: ['temperate_forest', 'boreal_forest', 'tropical_forest', 'wetland'],
  },
  {
    words: /\b(desert|deserto|desierto|wuste|sands|areias|arenas|dunes|dunas|erg)\b/,
    biomes: ['desert', 'semi_arid', 'badlands', 'salt_flat'],
  },
  {
    words: /\b(steppe|estepe|estepa|prairie|pradaria|pampas?)\b/,
    biomes: ['grassland', 'semi_arid', 'savanna', 'farmland'],
  },
  { words: /\b(savanna|savana|sabana|savane)\b/, biomes: ['savanna', 'grassland', 'semi_arid'] },
  {
    words:
      /\b(marsh|swamp|fen|bog|pantano|brejo|pantanal|varzea|marais|sumpf|palude|mangroves?|mangue)\b/,
    biomes: ['wetland', 'tropical_forest'],
  },
  { words: /\b(tundra)\b/, biomes: ['tundra', 'ice', 'boreal_forest'] },
  { words: /\b(ice|glaciers?|gelo|geleiras?|hielo|glaciar)\b/, biomes: ['ice', 'tundra'] },
];

/** The biomes a name implies, or null. */
export function impliedBiomes(name) {
  const n = normalizeName(name);
  return NAME_BIOMES.find(e => e.words.test(n))?.biomes ?? null;
}

/** The biome drawn at p: the last biome polygon containing it (later ones are painted on top). */
export function biomeAt(world, p) {
  for (let i = world.biomes.length - 1; i >= 0; i--)
    if (pointInPoly(p, world.biomes[i].polygon)) return world.biomes[i].type;
  return null;
}

/** Water test for the painting; a salt lake may also be painted as a pale, unsaturated flat. */
const looksLikeWater = (r, g, b, salt) =>
  (b - r > 25 && b >= g - 12) || (salt && r > 185 && g > 185 && b > 185 && b >= r - 15);

/**
 * The composition QA of one composed map.
 * @param {object} world  world.json
 * @param {object} stats  composeMap(...).stats (the label layout's record)
 * @param {{ grid?: { w: number, h: number, data: Uint8Array } }} [options]
 *   grid: the painting as an RGBA grid covering the frame (analysis/base-image.mjs readImageGrid)
 * @returns {{ counts: Record<string, number>, issues: { check: string, text: string }[], total: number }}
 */
export function compositionQA(world, stats, { grid, vectorWater = false } = {}) {
  const w = normalize(world);
  const landTest = makeLandTest(w);
  const F = frameOf(w);
  const issues = [];
  const add = (check, text) => issues.push({ check, text });
  const labels = stats.labels ?? [];

  // broken text on a path
  for (const l of labels)
    if (
      l.bend &&
      !l.straight &&
      (l.bend.perGlyph > LABEL_BEND.perGlyph || l.bend.total > LABEL_BEND.total)
    )
      add(
        'broken',
        `"${l.text}" bends ${l.bend.perGlyph.toFixed(0)}° between glyphs and ${l.bend.total.toFixed(0)}° in all (limits ${LABEL_BEND.perGlyph}° and ${LABEL_BEND.total}°)`,
      );

  // duplicates
  const byName = new Map();
  for (const l of labels) {
    const k = normalizeName(l.text);
    if (k) byName.set(k, [...(byName.get(k) ?? []), l]);
  }
  for (const group of byName.values())
    if (group.length > 1)
      add(
        'duplicates',
        `"${group[0].text}" is written ${group.length} times (${group.map(l => l.kind).join(', ')})`,
      );

  // under furniture, on another label
  for (const l of labels)
    for (const f of stats.furniture ?? [])
      if (l.boxes.some(b => overlaps(b, f.box)))
        add('underFurniture', `"${l.text}" is under the ${f.name}`);
  for (let i = 0; i < labels.length; i++)
    for (let j = i + 1; j < labels.length; j++)
      if (labels[i].boxes.some(a => labels[j].boxes.some(b => overlaps(a, b, 0.1))))
        add('overlapping', `"${labels[i].text}" and "${labels[j].text}" overlap`);

  for (const o of stats.omitted ?? [])
    add('omitted', `${o.kind} "${o.text}" left out: no spot clear of other text and symbols`);

  // lines through area names
  const lines = [
    ...[...deriveBorders(w.nations).map(b => b.line), ...w.borders].map(points => ({
      points,
      kind: 'border',
    })),
    ...w.seaFeatures
      .filter(s => s.type === 'current' && s.path?.length >= 2)
      .map(s => ({ points: s.path, kind: `current${s.name ? ` "${s.name}"` : ''}` })),
    ...w.routes
      .filter(r => r.path?.length >= 2)
      .map(r => ({ points: r.path, kind: `${r.kind || 'road'}${r.name ? ` "${r.name}"` : ''}` })),
  ];
  for (const l of labels.filter(l => ['nation', 'sea', 'region'].includes(l.kind)))
    for (const line of lines) {
      // borders are clipped to the land: one cannot cross a name at sea
      if (line.kind === 'border' && l.kind === 'sea') continue;
      if (l.boxes.some(b => polylineHitsBox(line.points, shrink(b))))
        add('crossed', `${line.kind} crosses the ${l.kind} name "${l.text}"`);
    }

  // route ends
  const places = [...w.cities, ...w.landmarks].filter(
    p => Number.isFinite(p.x) && Number.isFinite(p.y),
  );
  const atEdge = ([x, y]) => x < 1 || y < 1 || x > F.W - 1 || y > F.H - 1;
  for (const r of w.routes) {
    if (!(r.path?.length >= 2) || !places.length) continue;
    for (const end of [r.path[0], r.path.at(-1)]) {
      if (atEdge(end)) continue; // the route leaves the map
      const nearest = places.reduce((best, p) =>
        dist(end, [p.x, p.y]) < dist(end, [best.x, best.y]) ? p : best,
      );
      const d = dist(end, [nearest.x, nearest.y]);
      if (d > ROUTE_END_TOLERANCE)
        add(
          'routeEnds',
          `${r.kind || 'road'} "${r.name ?? ''}" ends ${d.toFixed(2)} u from ${nearest.name} (${end.map(v => +v.toFixed(1)).join(', ')})`,
        );
    }
  }

  // region names over the biome they name
  if (w.biomes.length)
    for (const l of labels.filter(l => l.kind === 'region')) {
      const wanted = impliedBiomes(l.text);
      if (!wanted) continue;
      // three points along the name: its middle and both ends
      const centre = b => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
      const b = l.boxes[0],
        tall = b.y1 - b.y0 > b.x1 - b.x0;
      const along = f =>
        tall
          ? [(b.x0 + b.x1) / 2, b.y0 + (b.y1 - b.y0) * f]
          : [b.x0 + (b.x1 - b.x0) * f, (b.y0 + b.y1) / 2];
      const samples =
        l.boxes.length > 1
          ? [l.boxes[0], l.boxes[l.boxes.length >> 1], l.boxes.at(-1)].map(centre)
          : [along(0.5), along(0.2), along(0.8)];
      const found = samples.map(p => biomeAt(w, p));
      const agree = found.filter(t => wanted.includes(t)).length;
      if (agree < 2)
        add(
          'regionBiome',
          `"${l.text}" sits on ${[...new Set(found.map(t => t ?? 'bare land'))].join(' / ')}, not ${wanted[0].replace('_', ' ')}`,
        );
    }

  // named lakes the painting does not show (not asked when the vector layer draws the water)
  if (grid && !vectorWater)
    for (const lake of w.lakes.filter(l => l.name)) {
      const rx = lake.rx ?? 1,
        ry = lake.ry ?? 0.6;
      const wet = (x, y) => {
        const gx = Math.floor((x / F.W) * grid.w),
          gy = Math.floor((y / F.H) * grid.h);
        if (gx < 0 || gy < 0 || gx >= grid.w || gy >= grid.h) return null;
        const i = (gy * grid.w + gx) * 4;
        return looksLikeWater(grid.data[i], grid.data[i + 1], grid.data[i + 2], lake.salt);
      };
      const share = pts => {
        const seen = pts.map(([x, y]) => wet(x, y)).filter(v => v !== null);
        return seen.length ? seen.filter(Boolean).length / seen.length : 0;
      };
      // the lake itself: water inside 80 % of its radii, where the world has land (the sea next to a
      // lake drawn on the coast is not the lake)
      const inner = [];
      for (let dy = -0.8; dy <= 0.8; dy += 0.2)
        for (let dx = -0.8; dx <= 0.8; dx += 0.2)
          if (dx * dx + dy * dy <= 0.64) inner.push([lake.x + dx * rx, lake.y + dy * ry]);
      const onLand = inner.filter(p => landTest.inLand(p));
      // its shore: a ring 0.8 units outside it, which must be mostly land, or the lake reads as sea
      const ring = [];
      for (let a = 0; a < 24; a++) {
        const t = (a / 24) * 2 * Math.PI;
        ring.push([lake.x + Math.cos(t) * (rx + 0.8), lake.y + Math.sin(t) * (ry + 0.8)]);
      }
      const water = share(onLand),
        shoreWater = share(ring);
      if (onLand.length < inner.length * 0.5)
        add('invisible', `lake "${lake.name}": half of it or more is outside the land`);
      else if (water < 0.35)
        add(
          'invisible',
          `lake "${lake.name}": only ${(water * 100).toFixed(0)}% of it looks like water in the painting`,
        );
      else if (shoreWater > 0.5)
        add(
          'invisible',
          `lake "${lake.name}": ${(shoreWater * 100).toFixed(0)}% of its shore is water in the painting, so it reads as sea`,
        );
    }

  const counts = Object.fromEntries(Object.keys(QA_CHECKS).map(k => [k, 0]));
  for (const i of issues) counts[i.check]++;
  if (!grid) counts.invisible = null; // not measured without the painting
  return { counts, issues, total: issues.length };
}

/** A label box less its padding, so a line that only grazes the halo is not counted. */
const shrink = b => {
  const dx = (b.x1 - b.x0) * 0.08,
    dy = (b.y1 - b.y0) * 0.2;
  return { x0: b.x0 + dx, y0: b.y0 + dy, x1: b.x1 - dx, y1: b.y1 - dy };
};

/** The report as printed by `wmb compose`. */
export function formatQA({ counts, issues }) {
  const lines = ['Composition QA:'];
  for (const [check, description] of Object.entries(QA_CHECKS)) {
    const n = counts[check];
    lines.push(
      `  ${n === null ? ' - ' : n ? 'FAIL' : ' ok '} ${String(n ?? '–').padStart(3)}  ${description}`,
    );
    for (const i of issues.filter(i => i.check === check).slice(0, 8))
      lines.push(`          ${i.text}`);
    const more = issues.filter(i => i.check === check).length - 8;
    if (more > 0) lines.push(`          ... and ${more} more (final/qa.json)`);
  }
  return lines.join('\n');
}
