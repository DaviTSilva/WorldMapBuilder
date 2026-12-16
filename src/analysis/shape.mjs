// Shape metrics: does the map look like a place, or like a diagram?
//
// The validator checks topology (cities on land, rivers reaching the sea). These metrics check the
// things a reader notices in two seconds and topology cannot see: disc-shaped islands, coasts made of
// long straight or axis-aligned runs, rivers drawn with a ruler, rectangular biomes, sparse forest
// texture. Each metric has a threshold (from the product review of v1) and a verdict.
//
// Everything is measured on world.json geometry before the coastline is roughened: roughening adds
// high-frequency teeth but does not change the large shape, which is what these metrics are about.
import {
  dist,
  distToSeg,
  pathLength,
  pointInPoly,
  polyArea,
  bounds,
  resample,
} from '../core/geometry.mjs';
import { frameOf, normalize } from '../core/schema.mjs';
import { offMapEntry } from './coverage.mjs';
import { textureMarks } from '../render/sketch.mjs';

/** Thresholds of the acceptance criteria. */
export const SHAPE_LIMITS = {
  islandCircularity: 0.75, // 4πA/P² of every island of MIN_ISLAND units² or more (1 = perfect disc)
  // share of coastline within ±8° of horizontal or vertical. A coast with no bias at all measures
  // 17.8 % (±8° around two axes is 32° of 180°), so the limit sits a little above chance
  coastAxisShare: 0.22,
  coastStraightRun: 7, // longest stretch of coast that stays within 0.25 units of a straight line
  riverSinuosity: 1.3, // path length / straight distance, for rivers at least 12 units long
  rectangularBiomes: 0,
  canopyCover: 0.7, // share of tropical forest covered by canopy marks in the sketch
  isthmusRatio: 3, // widest / narrowest cross-section of an isthmus
  isthmusInflections: 2, // changes of bend direction along its centre line
  deltaChannels: 4, // channels that reach the sea, the main one included
  deltaIsland: 6, // largest land (units²) between two neighbouring channels
};

const AXIS_TOLERANCE = 8; // degrees
const CHORD = 2; // coast direction is measured over 2-unit chords, so vertex density does not matter
const STRAIGHT_TOLERANCE = 0.25;
const MIN_RIVER_LENGTH = 12;
const SMALL_LAND = 60; // landmasses under this area (units²) count as islands
// islets smaller than this are round at any drawing resolution (a few pixels across): not measured.
// `islands[]` discs are still reported, whatever their size
const MIN_ISLAND = 2;

/**
 * @returns {{ metrics: { id: string, label: string, value: string, limit: string, ok: boolean|null,
 *   detail?: string }[], warnings: string[], outline: string[] }}
 *   ok is null when the world has nothing to measure for that criterion. outline: the warnings about
 *   the drawn outlines (round islands, straight or axis-bound coasts, straight rivers, rectangular
 *   biomes), which a model that draws the coast itself must fix.
 */
export function shapeReport(world) {
  const w = normalize(world);
  const F = frameOf(w);
  const metrics = [];
  const warnings = [];
  const add = m => metrics.push(m);
  // outline problems: a model that draws the coast itself must fix them (analyze makes them errors)
  const outlineProblems = [];
  const outline = message => {
    warnings.push(message);
    outlineProblems.push(message);
  };

  // ---- islands --------------------------------------------------------------------------------
  const islands = [
    ...w.islands.map((i, k) => ({ name: i.name || `islands[${k}]`, circularity: 1, disc: true })),
    ...w.land
      .filter(l => Array.isArray(l.polygon) && l.polygon.length >= 3)
      .filter(l => {
        const a = polyArea(l.polygon);
        return a >= MIN_ISLAND && a < SMALL_LAND && !touchesFrame(l.polygon, F);
      })
      .map(l => ({ name: l.name || l.id, circularity: circularity(l.polygon), disc: false })),
  ];
  const discs = islands.filter(i => i.disc);
  const round = islands.filter(i => i.circularity >= SHAPE_LIMITS.islandCircularity);
  add({
    id: 'islandCircularity',
    label: 'Island circularity (max 4πA/P²)',
    value: islands.length ? Math.max(...islands.map(i => i.circularity)).toFixed(2) : '–',
    limit: `< ${SHAPE_LIMITS.islandCircularity}`,
    ok: islands.length ? round.length === 0 : null,
    detail: discs.length ? `${discs.length} island(s) are discs` : undefined,
  });
  if (discs.length)
    outline(
      `${discs.length} island(s) are perfect discs (islands[] {x,y,r}), which the painter reproduces as circles: ${names(discs)}. Draw them as small land[] polygons, elongated and irregular.`,
    );
  for (const i of round.filter(i => !i.disc))
    outline(
      `island "${i.name}" is almost round (circularity ${i.circularity.toFixed(2)}). Give it an elongated, irregular outline.`,
    );

  // ---- coastline -------------------------------------------------------------------------------
  const chains = w.land
    .filter(l => Array.isArray(l.polygon) && l.polygon.length >= 3)
    .flatMap(l => coastChains(l.polygon, F).map(points => ({ name: l.name || l.id, points })));
  let total = 0,
    axis = 0,
    longest = { length: 0 };
  for (const chain of chains) {
    const pts = resample(chain.points, 0.5);
    const step = Math.round(CHORD / 0.5);
    for (let i = 0; i + step < pts.length; i += step) {
      const a = pts[i],
        b = pts[i + step];
      const len = dist(a, b);
      total += len;
      const deg = (Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])) * 180) / Math.PI;
      const offAxis = Math.min(deg % 90, 90 - (deg % 90));
      if (offAxis <= AXIS_TOLERANCE) axis += len;
    }
    const run = longestStraightRun(pts);
    if (run.length > longest.length) longest = { ...run, name: chain.name };
  }
  const axisShare = total ? axis / total : 0;
  add({
    id: 'coastAxisShare',
    label: 'Coast running horizontal/vertical (±8°)',
    value: pct(axisShare),
    limit: `< ${pct(SHAPE_LIMITS.coastAxisShare)}`,
    ok: total ? axisShare < SHAPE_LIMITS.coastAxisShare : null,
  });
  if (total && axisShare >= SHAPE_LIMITS.coastAxisShare)
    outline(
      `${pct(axisShare)} of the coastline runs horizontal or vertical: landmasses read as rectangles. Add peninsulas, bays and capes, and avoid long runs at the same x or y.`,
    );
  add({
    id: 'coastStraightRun',
    label: 'Longest straight stretch of coast',
    value: `${longest.length.toFixed(1)} u`,
    limit: `< ${SHAPE_LIMITS.coastStraightRun} u`,
    ok: total ? longest.length < SHAPE_LIMITS.coastStraightRun : null,
    detail: longest.from ? `${longest.name}, ${xy(longest.from)} → ${xy(longest.to)}` : undefined,
  });
  if (longest.length >= SHAPE_LIMITS.coastStraightRun * 2)
    outline(
      `coast of "${longest.name}" is a straight line for ${longest.length.toFixed(0)} units, from ${xy(longest.from)} to ${xy(longest.to)}. Break it with a bay, a cape or an estuary.`,
    );

  // ---- rivers -----------------------------------------------------------------------------------
  const rivers = w.rivers
    .filter(r => Array.isArray(r.path) && r.path.length >= 2)
    .map(r => ({
      name: r.name || '(river)',
      length: pathLength(r.path),
      sinuosity: pathLength(r.path) / (dist(r.path[0], r.path.at(-1)) || 1),
    }))
    .filter(r => r.length >= MIN_RIVER_LENGTH);
  const straight = rivers.filter(r => r.sinuosity < SHAPE_LIMITS.riverSinuosity);
  add({
    id: 'riverSinuosity',
    label: `River sinuosity (rivers ≥ ${MIN_RIVER_LENGTH} u, min)`,
    value: rivers.length ? Math.min(...rivers.map(r => r.sinuosity)).toFixed(2) : '–',
    limit: `≥ ${SHAPE_LIMITS.riverSinuosity}`,
    ok: rivers.length ? straight.length === 0 : null,
    detail: straight.length ? `below: ${names(straight)}` : undefined,
  });
  if (straight.length)
    outline(
      `river(s) drawn almost straight (sinuosity under ${SHAPE_LIMITS.riverSinuosity}): ${straight.map(r => `${r.name} ${r.sinuosity.toFixed(2)}`).join(', ')}. Lowland rivers meander: add bends, one point every 1-2 units.`,
    );

  // ---- biomes -----------------------------------------------------------------------------------
  const rectangles = w.biomes.filter(b => Array.isArray(b.polygon) && isRectangular(b.polygon));
  add({
    id: 'rectangularBiomes',
    label: 'Rectangular biomes',
    value: String(rectangles.length),
    limit: `${SHAPE_LIMITS.rectangularBiomes}`,
    ok: w.biomes.length ? rectangles.length <= SHAPE_LIMITS.rectangularBiomes : null,
    detail: rectangles.length ? rectangles.map(b => b.type).join(', ') : undefined,
  });
  if (rectangles.length)
    outline(
      `${rectangles.length} biome(s) are axis-aligned rectangles (${rectangles.map(b => b.type).join(', ')}); the straight edges show through the painting. Follow relief, rivers and coast instead.`,
    );

  const cover = canopyCover(w);
  add({
    id: 'canopyCover',
    label: 'Tropical forest canopy cover in the sketch',
    value: cover === null ? '–' : pct(cover),
    limit: `≥ ${pct(SHAPE_LIMITS.canopyCover)}`,
    ok: cover === null ? null : cover >= SHAPE_LIMITS.canopyCover,
  });

  // ---- isthmus (terrain plan features) ---------------------------------------------------------
  const isthmuses = (w.terrain?.features ?? []).filter(f => f.type === 'isthmus' && f.from && f.to);
  const shapes = isthmuses.map(f => isthmusShape(w, f));
  const bad = shapes.filter(
    m =>
      m.cut ||
      m.ratio < SHAPE_LIMITS.isthmusRatio ||
      m.inflections < SHAPE_LIMITS.isthmusInflections,
  );
  const cut = bad.find(m => m.cut);
  add({
    id: 'isthmus',
    label: 'Isthmus width ratio and inflections',
    value: shapes.length
      ? shapes.map(m => (m.cut ? 'cut' : `${m.ratio.toFixed(1)}x/${m.inflections}`)).join(' ')
      : '–',
    limit: `≥ ${SHAPE_LIMITS.isthmusRatio}x, ≥ ${SHAPE_LIMITS.isthmusInflections} infl.`,
    ok: shapes.length ? bad.length === 0 : null,
    detail: cut ? `cut near ${xy(cut.cut)}` : undefined,
  });
  for (const m of bad)
    warnings.push(
      m.cut
        ? `the isthmus is cut by the sea near ${xy(m.cut)}: widen it (minWidth) or move its ends onto the land.`
        : `the isthmus is too regular (width ratio ${m.ratio.toFixed(1)}, ${m.inflections} inflections): give it a wider maxWidth and more bends.`,
    );

  // ---- deltas (terrain plan features) ------------------------------------------------------------
  const deltas = (w.terrain?.features ?? [])
    .filter(f => f.type === 'delta' && f.river)
    .map(f => ({ river: f.river, ...deltaShape(w, f.river) }));
  const weak = deltas.filter(
    d => d.channels < SHAPE_LIMITS.deltaChannels || d.island < SHAPE_LIMITS.deltaIsland,
  );
  add({
    id: 'delta',
    label: 'Delta channels and largest river island',
    value: deltas.length
      ? deltas.map(d => `${d.channels}ch/${d.island.toFixed(1)}u²`).join(' ')
      : '–',
    limit: `≥ ${SHAPE_LIMITS.deltaChannels} ch, ≥ ${SHAPE_LIMITS.deltaIsland} u²`,
    ok: deltas.length ? weak.length === 0 : null,
    detail: weak.length ? `weak: ${weak.map(d => d.river).join(', ')}` : undefined,
  });
  for (const d of weak)
    warnings.push(
      `the delta of "${d.river}" has ${d.channels} channel(s) and its largest island is ${d.island.toFixed(1)} units²: raise "channels" and "width" of its delta feature.`,
    );

  // ---- sea hazards: reefs, shoals, currents, trenches (drawn on the map with legend rows) ---------
  // The map cannot know whether the story isolates a place; it checks that every sea feature the
  // plan asks for was drawn. Without a plan, drawn sea features pass; with none at all, n/a.
  const SEA_PLAN = ['reef_belt', 'shoal', 'current', 'trench'];
  const planned = (w.terrain?.features ?? []).filter(f => SEA_PLAN.includes(f.type)).length;
  const drawn = (w.seaFeatures ?? []).length;
  const kinds = [...new Set((w.seaFeatures ?? []).map(s => s.type))];
  add({
    id: 'seaHazards',
    label: 'Isolation shown by reefs, shoals or currents',
    value: planned ? `${drawn}/${planned}` : drawn ? String(drawn) : '–',
    limit: 'every planned one drawn',
    ok: planned ? drawn >= planned : drawn ? true : null,
    detail: kinds.length ? kinds.join(', ') : undefined,
  });
  if (planned > drawn)
    warnings.push(
      `only ${drawn} of the ${planned} sea features of the plan were drawn: move the missing ones into open sea.`,
    );

  // ---- schema coverage: every place the story names is on the map (meta.coverage, analysis/coverage.mjs)
  // a place listed in meta.offMap was left out on purpose (even when coverage was measured before
  // the decision was written down)
  const coverage = w.meta?.coverage;
  const decided = [...(coverage?.offMap ?? [])];
  const missing = [];
  for (const m of coverage?.missing ?? []) {
    const decision = offMapEntry(w, m.name);
    if (decision) decided.push({ ...m, reason: decision.reason });
    else missing.push(m);
  }
  const offNote = decided.length
    ? `off the map by decision: ${decided.map(m => m.name).join(', ')}`
    : '';
  add({
    id: 'schemaCoverage',
    label: 'Story places missing from the map',
    value: coverage ? String(missing.length) : 'n/a',
    limit: coverage ? '0' : 'needs the digest (wmb analyze)',
    ok: coverage ? missing.length === 0 : null,
    detail:
      (missing.length
        ? missing
            .slice(0, 6)
            .map(m => `${m.name} (${m.kind})`)
            .join(', ') + (missing.length > 6 ? ', ...' : '')
        : '') +
        (missing.length && offNote ? '; ' : '') +
        offNote || undefined,
  });
  if (missing.length)
    warnings.push(
      `${missing.length} place(s) of the story are not on the map: ${missing.map(m => `"${m.name}" (${m.kind})`).join(', ')}. Add each one where its kind belongs (a city, landmark, region or sea label, or a terrain feature).`,
    );

  return { metrics, warnings, outline: outlineProblems };
}

/** One line per metric, for the CLI. */
export function formatShapeReport({ metrics }) {
  const mark = ok => (ok === null ? '  -  ' : ok ? ' ok  ' : ' FAIL');
  const width = Math.max(...metrics.map(m => m.label.length));
  const lines = metrics.map(
    m =>
      `${mark(m.ok)} ${m.label.padEnd(width)}  ${m.value.padStart(7)}  (limit ${m.limit})${m.detail ? `  ${m.detail}` : ''}`,
  );
  const measured = metrics.filter(m => m.ok !== null);
  lines.push(
    `\n${measured.filter(m => m.ok).length}/${measured.length} measurable criteria met; ${metrics.length - measured.length} not measurable yet.`,
  );
  return lines.join('\n');
}

/**
 * Cross-sections of an isthmus every half unit between its ends (10-90 % of the way): the width of
 * the land run under the centre line and how far that run sits from the straight line between the
 * ends. Returns the width ratio, the inflections of the smoothed centre line, and where it is cut.
 */
function isthmusShape(w, f) {
  const polys = w.land
    .filter(l => Array.isArray(l.polygon) && l.polygon.length >= 3)
    .map(l => l.polygon);
  const onLand = p => polys.some(poly => pointInPoly(p, poly));
  const L = dist(f.from, f.to);
  const dir = [(f.to[0] - f.from[0]) / L, (f.to[1] - f.from[1]) / L],
    nrm = [-dir[1], dir[0]];
  const reach = 0.15 * L + (f.maxWidth ?? 4) + 1;
  const widths = [],
    centres = [];
  let prev = 0;
  for (let t = 0.1; t <= 0.9001; t += 0.5 / L) {
    const c = [f.from[0] + dir[0] * L * t, f.from[1] + dir[1] * L * t];
    const runs = [];
    let start = null;
    for (let s = -reach; s <= reach + 1e-9; s += 0.1) {
      const land = onLand([c[0] + nrm[0] * s, c[1] + nrm[1] * s]);
      if (land && start === null) start = s;
      if ((!land || s + 0.1 > reach) && start !== null) {
        runs.push([start, s]);
        start = null;
      }
    }
    if (!runs.length) return { cut: c, ratio: 0, inflections: 0 };
    const mid = r => (r[0] + r[1]) / 2;
    const run = runs.reduce((a, b) => (Math.abs(mid(a) - prev) <= Math.abs(mid(b) - prev) ? a : b));
    prev = mid(run);
    widths.push(Math.max(0.1, run[1] - run[0]));
    centres.push(prev);
  }
  const smooth = centres.map((_, i) => {
    const win = centres.slice(Math.max(0, i - 3), i + 4);
    return win.reduce((a, b) => a + b, 0) / win.length;
  });
  let inflections = 0,
    sign = 0;
  for (let i = 1; i < smooth.length - 1; i++) {
    const d2 = smooth[i - 1] - 2 * smooth[i] + smooth[i + 1];
    if (Math.abs(d2) < 0.004) continue;
    if (sign && Math.sign(d2) !== sign) inflections++;
    sign = Math.sign(d2);
  }
  return { ratio: Math.max(...widths) / Math.min(...widths), inflections, cut: null };
}

/**
 * Channels of a delta (distributaries carry `delta: <river>`; the river itself is the main one) and
 * the largest land area enclosed between two neighbouring channels, sampled every 0.2 units.
 */
function deltaShape(w, river) {
  const main = w.rivers.find(r => r.name === river && Array.isArray(r.path));
  const arms = w.rivers.filter(
    r => r.delta === river && Array.isArray(r.path) && r.path.length > 1,
  );
  if (!main || !arms.length) return { channels: main ? 1 : 0, island: 0 };
  const start = arms[0].path[0];
  const from = main.path.findIndex(p => dist(p, start) < 0.05);
  const lines = [main.path.slice(Math.max(0, from)), ...arms.map(a => a.path)];
  const angle = l => Math.atan2(l.at(-1)[1] - start[1], l.at(-1)[0] - start[0]);
  lines.sort((a, b) => angle(a) - angle(b));
  const polys = w.land.filter(l => Array.isArray(l.polygon)).map(l => l.polygon);
  let island = 0;
  for (let k = 0; k < lines.length - 1; k++) {
    const wedge = [...lines[k], ...lines[k + 1].slice().reverse()];
    const b = bounds(wedge);
    let cells = 0;
    for (let y = b.y0; y <= b.y1; y += 0.2)
      for (let x = b.x0; x <= b.x1; x += 0.2)
        if (pointInPoly([x, y], wedge) && polys.some(poly => pointInPoly([x, y], poly))) cells++;
    island = Math.max(island, cells * 0.04);
  }
  return { channels: lines.length, island };
}

// ---- helpers ------------------------------------------------------------------------------------

const pct = v => `${(v * 100).toFixed(0)}%`;
const xy = p => `(${p[0].toFixed(0)},${p[1].toFixed(0)})`;
const names = list => list.map(i => i.name).join(', ');

export function circularity(poly) {
  const perimeter = pathLength([...poly, poly[0]]);
  return perimeter ? (4 * Math.PI * polyArea(poly)) / perimeter ** 2 : 0;
}

const onFrameEdge = (a, b, F) => {
  const e = 0.01;
  return (
    (a[0] <= e && b[0] <= e) ||
    (a[0] >= F.W - e && b[0] >= F.W - e) ||
    (a[1] <= e && b[1] <= e) ||
    (a[1] >= F.H - e && b[1] >= F.H - e)
  );
};

const touchesFrame = (poly, F) =>
  poly.some((a, i) => onFrameEdge(a, poly[(i + 1) % poly.length], F));

/**
 * The real coastline of a polygon as open polylines: edges that lie on the map frame are not coast
 * (the land simply continues off the map), so they split the outline into chains.
 */
export function coastChains(poly, F) {
  const n = poly.length;
  const coast = i => !onFrameEdge(poly[i], poly[(i + 1) % n], F);
  const start = [...Array(n).keys()].find(i => !coast(i));
  if (start === undefined) return [[...poly, poly[0]]];
  const chains = [];
  let current = null;
  for (let k = 1; k <= n; k++) {
    const i = (start + k) % n;
    if (coast(i)) {
      current ??= [poly[i]];
      current.push(poly[(i + 1) % n]);
    } else if (current) {
      chains.push(current);
      current = null;
    }
  }
  if (current) chains.push(current);
  return chains;
}

/** Longest run of consecutive points that all stay within STRAIGHT_TOLERANCE of their chord. */
export function longestStraightRun(pts) {
  let best = { length: 0 };
  for (let i = 0; i < pts.length - 1; i++) {
    let j = i + 1;
    while (j + 1 < pts.length) {
      const a = pts[i],
        b = pts[j + 1];
      let straight = true;
      for (let k = i + 1; k <= j && straight; k++)
        straight = distToSeg(pts[k], a, b) <= STRAIGHT_TOLERANCE;
      if (!straight) break;
      j++;
    }
    const length = dist(pts[i], pts[j]);
    if (length > best.length) best = { length, from: pts[i], to: pts[j] };
    if (j === pts.length - 1) break; // later starts can only be shorter
  }
  return best;
}

/** A polygon that fills its bounding box and whose edges are all horizontal or vertical. */
export function isRectangular(poly) {
  if (poly.length < 4) return false;
  const box = bounds(poly);
  if (!box.w || !box.h || polyArea(poly) / (box.w * box.h) < 0.9) return false;
  let axis = 0,
    total = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    const len = dist(a, b);
    const deg = (Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])) * 180) / Math.PI;
    if (Math.min(deg % 90, 90 - (deg % 90)) <= AXIS_TOLERANCE) axis += len;
    total += len;
  }
  return total > 0 && axis / total > 0.8;
}

/** Share of tropical-forest land covered by the sketch's canopy marks (grid sampling). */
function canopyCover(w) {
  const layers = textureMarks(w).filter(l => l.biome.type === 'tropical_forest');
  if (!layers.length) return null;
  const landPolys = w.land.map(l => l.polygon).filter(p => Array.isArray(p) && p.length >= 3);
  let inside = 0,
    covered = 0;
  for (const { biome, marks } of layers) {
    // bucket marks on a 1-unit grid so each sample only checks its neighbours
    const grid = new Map();
    for (const m of marks) {
      const key = `${Math.floor(m.x)},${Math.floor(m.y)}`;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(m);
    }
    const box = bounds(biome.polygon);
    for (let y = box.y0; y < box.y1; y += 0.25)
      for (let x = box.x0; x < box.x1; x += 0.25) {
        if (!pointInPoly([x, y], biome.polygon) || !landPolys.some(p => pointInPoly([x, y], p)))
          continue;
        inside++;
        let hit = false;
        for (let gx = Math.floor(x) - 1; gx <= Math.floor(x) + 1 && !hit; gx++)
          for (let gy = Math.floor(y) - 1; gy <= Math.floor(y) + 1 && !hit; gy++)
            hit = (grid.get(`${gx},${gy}`) ?? []).some(m => Math.hypot(m.x - x, m.y - y) <= m.r);
        if (hit) covered++;
      }
  }
  return inside ? covered / inside : null;
}
