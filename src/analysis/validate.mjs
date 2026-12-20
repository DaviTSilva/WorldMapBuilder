// Structural + geometric validation of world.json.
//
// The validator is the backbone of the analysis loop: it is the gate before anything is drawn, and its
// messages are written for a language model to act on. Each one names the element, says what is wrong
// in map units and hints at the fix, so the repair prompt can simply paste the report back.
import {
  pointInPoly,
  distToPolyline,
  selfIntersection,
  polyArea,
  dist,
} from '../core/geometry.mjs';
import {
  BIOMES,
  STATUS,
  LANDMARK_KINDS,
  ROUTE_KINDS,
  SEA_FEATURE_KINDS,
  SETTINGS,
  isHex,
  frameOf,
  normalize,
} from '../core/schema.mjs';
import { shapeReport } from './shape.mjs';
import { validateTerrain } from '../terrain/plan.mjs';
import { landIntegrity } from '../terrain/integrity.mjs';
import { offMapButDrawn } from './coverage.mjs';

const VOLCANO_ON_PLACE = 0.6; // a volcano closer than this to a named place hides its symbol
const RIVER_ROUTE_NEAR = 2.5; // a river-route point this close to a drawn river is on it

/** Point-in-land / lake / distance-to-coast predicates for a world (unroughened polygons). */
export function makeLandTest(world) {
  const w = normalize(world);
  const polys = w.land.map(l => l.polygon).filter(p => Array.isArray(p) && p.length >= 3);
  const isl = w.islands;
  const lakes = w.lakes;
  const inLand = p =>
    polys.some(poly => pointInPoly(p, poly)) ||
    isl.some(i => Math.hypot(p[0] - i.x, p[1] - i.y) <= (i.r || 0.5));
  const inLake = p =>
    lakes.some(l => ((p[0] - l.x) / (l.rx || 1)) ** 2 + ((p[1] - l.y) / (l.ry || 1)) ** 2 <= 1);
  const coastDist = p =>
    Math.min(
      ...polys.map(poly => distToPolyline(p, poly, true)),
      ...isl.map(i => Math.abs(Math.hypot(p[0] - i.x, p[1] - i.y) - (i.r || 0.5))),
    );
  return { inLand, inLake, coastDist, polys };
}

/** @returns {{ errors: string[], warnings: string[], stats: object }} */
export function validateWorld(world) {
  const errors = [],
    warnings = [];
  const error = m => errors.push(m),
    warn = m => warnings.push(m);
  if (!world || typeof world !== 'object')
    return { errors: ['world is not an object'], warnings, stats: {} };
  const w = normalize(world);
  const F = frameOf(w);
  const inFrame = ([x, y]) => x >= -2 && x <= F.W + 2 && y >= -2 && y <= F.H + 2;
  const okPt = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  const okPoly = (p, min = 3) => Array.isArray(p) && p.length >= min && p.every(okPt);
  const ctx = `(map is ${F.W} wide x ${F.H} tall units)`;

  if (!w.land.length) error('"land" is empty: at least one landmass polygon is required.');
  w.land.forEach((l, i) => {
    if (!okPoly(l.polygon))
      return error(`land[${i}] "${l.name}": polygon must be >= 3 valid [x,y] points.`);
    if (!l.polygon.every(inFrame))
      error(`land[${i}] "${l.name}": has points outside the frame ${ctx}.`);
    const x = selfIntersection(l.polygon);
    if (x)
      error(
        `land[${i}] "${l.name}": polygon crosses itself between edges ${x[0]} and ${x[1]} (near ${l.polygon[x[0]]}).`,
      );
    if (polyArea(l.polygon) < 0.05)
      warn(
        `land[${i}] "${l.name}": ${polyArea(l.polygon).toFixed(2)} sq units is too small to see at map scale.`,
      );
  });
  const T = makeLandTest(w); // T.inLand / T.inLake / T.coastDist

  // nations
  const nationIds = new Set();
  for (const [i, n] of w.nations.entries()) {
    if (!n.id || nationIds.has(n.id)) error(`nations[${i}]: missing or duplicate id "${n.id}".`);
    nationIds.add(n.id);
    if (!okPoly(n.polygon)) error(`nation "${n.id}": polygon invalid.`);
    else {
      const x = selfIntersection(n.polygon);
      if (x)
        error(
          `nation "${n.id}": polygon crosses itself between edges ${x[0]} and ${x[1]} (near ${n.polygon[x[0]]}).`,
        );
    }
    if (!isHex(n.color)) error(`nation "${n.id}": color must be "#RRGGBB".`);
    if (n.status && !STATUS.includes(n.status))
      warn(`nation "${n.id}": unknown status "${n.status}".`);
  }
  // coverage / overlap by sampling
  if (w.nations.length && !errors.length) {
    let land = 0,
      none = 0,
      multi = 0;
    const lost = {},
      clash = {};
    for (let y = 0.5; y < F.H; y += 1)
      for (let x = 0.5; x < F.W; x += 1) {
        if (!T.inLand([x, y])) continue;
        land++;
        const hit = w.nations.filter(n => okPoly(n.polygon) && pointInPoly([x, y], n.polygon));
        if (!hit.length) {
          none++;
          const k = `${Math.round(x / 10) * 10},${Math.round(y / 10) * 10}`;
          lost[k] = (lost[k] || 0) + 1;
        }
        if (hit.length > 1) {
          multi++;
          const k = hit.map(h => h.id).join('+');
          clash[k] = (clash[k] || 0) + 1;
        }
      }
    if (land) {
      const pn = (100 * none) / land,
        pm = (100 * multi) / land;
      if (pm > 2.5)
        error(
          `territories overlap on ${pm.toFixed(1)}% of the land (${Object.entries(clash)
            .map(([k, v]) => `${k}: ~${v} sq units`)
            .join(
              '; ',
            )}). Neighbouring nations must SHARE the exact same vertices along their common border and not overlap.`,
        );
      if (pn > 8)
        error(
          `${pn.toFixed(1)}% of the land belongs to no nation (gap clusters near x,y ≈ ${Object.keys(lost).slice(0, 6).join(' | ')}). Territories must tile the land with no gaps; extend polygons beyond the coast into the sea if needed.`,
        );
      else if (pn > 2) warn(`${pn.toFixed(1)}% of the land is unclaimed.`);
    }
  }

  // a nation is a territory someone rules: a people, a single hall or a monster's lair is a place.
  // On a journey or regional map (meta.mapFocus, from the digest) a "nation" with one town or none
  // is almost always one of those, promoted to fill the land; a political map keeps its city-states
  const political = !['journey', 'regional'].includes(w.meta?.mapFocus);
  for (const n of political ? [] : w.nations) {
    const held = w.cities.filter(c => c.nation === n.id).length;
    if (held < 2 && n.status !== 'disputed')
      error(
        `nation "${n.name ?? n.id}" holds ${held} settlement(s): a people, a lord's hall or a lair is a place (a city, a landmark) or a region label, not a state. Keep a nation only when the story gives it land it rules (a border, a frontier, towns); otherwise remove it and name its land with a region.`,
      );
  }

  // cities
  const cityIds = new Set(),
    caps = {};
  for (const [i, c] of w.cities.entries()) {
    if (!c.name || !Number.isFinite(c.x) || !Number.isFinite(c.y)) {
      error(`cities[${i}]: needs name, x, y.`);
      continue;
    }
    if (cityIds.has(c.id)) error(`duplicate city id "${c.id}".`);
    cityIds.add(c.id);
    const p = [c.x, c.y];
    if (!T.inLand(p) && T.coastDist(p) > 0.6)
      error(
        `city "${c.name}" at (${c.x},${c.y}) is in the sea (nearest coast ${T.coastDist(p).toFixed(1)} units away). Move it onto land or to the coast.`,
      );
    const n = w.nations.find(n => n.id === c.nation);
    if (c.nation && !n) error(`city "${c.name}": nation "${c.nation}" does not exist.`);
    else if (
      n &&
      okPoly(n.polygon) &&
      !pointInPoly(p, n.polygon) &&
      distToPolyline(p, n.polygon, true) > 0.8
    )
      error(
        `city "${c.name}" (${c.x},${c.y}) is assigned to "${n.id}" but lies outside that nation's polygon.`,
      );
    if (c.capital && c.nation) caps[c.nation] = (caps[c.nation] || 0) + 1;
    if (!c.reason) warn(`city "${c.name}" has no "reason" (why it is here).`);
  }
  for (let i = 0; i < w.cities.length; i++)
    for (let j = i + 1; j < w.cities.length; j++)
      if (dist([w.cities[i].x, w.cities[i].y], [w.cities[j].x, w.cities[j].y]) < 1.5)
        warn(
          `cities "${w.cities[i].name}" and "${w.cities[j].name}" are < 1.5 units apart: labels will collide.`,
        );
  for (const n of w.nations)
    if (!['colony', 'disputed'].includes(n.status) && !caps[n.id])
      warn(`nation "${n.id}" has no capital city.`);

  // water
  for (const [i, r] of w.rivers.entries()) {
    if (!okPoly(r.path, 2)) {
      error(`rivers[${i}] "${r.name}": path needs >= 2 points (source first, mouth last).`);
      continue;
    }
    const first = r.path[0],
      last = r.path.at(-1);
    if (!T.inLand(first) && !T.inLake(first))
      error(`river "${r.name}": source (${first}) is not on land.`);
    // a tributary ends where it meets another river
    const joinsRiver = w.rivers.some(
      other => other !== r && okPoly(other.path, 2) && distToPolyline(last, other.path) < 0.8,
    );
    const endOk = !T.inLand(last) || T.inLake(last) || T.coastDist(last) < 1.2 || joinsRiver;
    if (!endOk)
      error(
        `river "${r.name}": mouth (${last}) is inland, not at the sea, a lake or another river. Rivers must end at the sea, a lake, join another river, or vanish in a desert by ending in a salt lake.`,
      );
    const out = r.path.filter(p => !T.inLand(p) && !T.inLake(p) && T.coastDist(p) > 1.5).length;
    if (out > 1) warn(`river "${r.name}": ${out} points are out at sea.`);
  }
  for (const [i, l] of w.lakes.entries())
    if (!T.inLand([l.x, l.y])) error(`lakes[${i}] "${l.name}" is not on land.`);
  // a salt lake is endorheic: its river dies in it, in the bottom of an inland basin, so it cannot
  // touch the sea, and its centre should lie well inland (3 % of the map's width from the coast)
  const inland = +(0.03 * F.W).toFixed(2);
  for (const l of w.lakes.filter(l => l.salt && T.inLand([l.x, l.y]))) {
    const centre = T.coastDist([l.x, l.y]),
      shore = centre - Math.max(l.rx ?? 1, l.ry ?? 0.6);
    if (shore <= 0.3)
      error(
        `lake "${l.name}" is a salt (endorheic) lake but touches the coast at (${l.x},${l.y}): move it inland, at least ${inland} units from the coast, into the low ground its river flows to.`,
      );
    else if (centre < inland)
      warn(
        `salt lake "${l.name}" lies ${centre.toFixed(1)} units from the coast; an endorheic lake lies in an inland basin, at least ${inland} units (3 % of the map's width) from the coast.`,
      );
  }
  for (const [i, m] of w.mountains.entries()) {
    if (!okPoly(m.path, 2)) {
      error(`mountains[${i}] "${m.name}": path needs >= 2 points.`);
      continue;
    }
    const on = m.path.filter(p => T.inLand(p)).length / m.path.length;
    if (on < 0.7)
      warn(`mountain range "${m.name}": only ${(on * 100) | 0}% of its path is on land.`);
  }
  for (const [i, b] of w.biomes.entries()) {
    if (!BIOMES[b.type])
      error(`biomes[${i}]: unknown type "${b.type}". Allowed: ${Object.keys(BIOMES).join(', ')}.`);
    if (!okPoly(b.polygon)) error(`biomes[${i}]: polygon invalid.`);
  }
  for (const s of w.seas)
    if (!Number.isFinite(s.x) || !Number.isFinite(s.y)) error(`sea "${s.name}": needs x,y.`);
  for (const s of w.seas)
    if (T.inLand([s.x, s.y])) warn(`sea label "${s.name}" is positioned on land.`);

  // landmarks and routes
  for (const [i, l] of w.landmarks.entries()) {
    if (!Number.isFinite(l.x) || !Number.isFinite(l.y) || !inFrame([l.x, l.y])) {
      error(`landmarks[${i}] "${l.name}": needs x, y inside the map.`);
      continue;
    }
    if (l.kind && !LANDMARK_KINDS.includes(l.kind))
      warn(
        `landmark "${l.name}": unknown kind "${l.kind}" (drawn as "other"). Use: ${LANDMARK_KINDS.join(', ')}.`,
      );
    const atSea = !T.inLand([l.x, l.y]) && T.coastDist([l.x, l.y]) > 0.6;
    if (atSea && !['battle', 'port', 'other'].includes(l.kind))
      warn(`landmark "${l.name}" at (${l.x},${l.y}) is in the sea.`);
  }
  for (const h of w.hills)
    if (!T.inLand([h.x, h.y]))
      warn(`hill "${h.name || '(unnamed)'}" at (${h.x},${h.y}) is in the sea: it is not drawn.`);
  // a volcano drawn on a town or a landmark reads as one place with two symbols
  for (const v of w.volcanoes) {
    const place = [...w.cities, ...w.landmarks].find(
      p => p.name && Math.hypot(p.x - v.x, p.y - v.y) < VOLCANO_ON_PLACE,
    );
    if (place)
      warn(
        `volcano at (${v.x},${v.y}) sits on "${place.name}": the map draws both symbols on one spot. Drop the volcano, or give the place a landmark kind (mine, ruin...) if that is what it is.`,
      );
  }
  for (const [i, r] of w.routes.entries()) {
    if (!okPoly(r.path, 2) || !r.path.every(inFrame)) {
      error(`routes[${i}] "${r.name ?? ''}": path needs >= 2 points inside the map.`);
      continue;
    }
    if (r.kind && !ROUTE_KINDS.includes(r.kind))
      warn(`route "${r.name ?? i}": unknown kind "${r.kind}". Use: ${ROUTE_KINDS.join(', ')}.`);
    if (r.kind === 'river') {
      // a voyage on a river or a lake: its points lie on water, on a drawn river or in a lake
      const onWater = p =>
        !T.inLand(p) ||
        w.lakes.some(
          l => ((p[0] - l.x) / (l.rx ?? 1)) ** 2 + ((p[1] - l.y) / (l.ry ?? 0.6)) ** 2 <= 1.2,
        ) ||
        w.rivers.some(rv => rv.path?.length > 1 && distToPolyline(p, rv.path) <= RIVER_ROUTE_NEAR);
      const share = r.path.filter(onWater).length / r.path.length;
      if (share < 0.6)
        warn(
          `river route "${r.name ?? i}": only ${(share * 100) | 0}% of its points are on a river or a lake; draw it along the river it follows.`,
        );
      continue;
    }
    const onLand = r.path.filter(p => T.inLand(p)).length / r.path.length;
    if (r.kind === 'sea' && onLand > 0.5)
      warn(`sea route "${r.name ?? i}": ${(onLand * 100) | 0}% of its points are on land.`);
    if (r.kind !== 'sea' && onLand < 0.6)
      warn(
        `route "${r.name ?? i}": only ${(onLand * 100) | 0}% of its points are on land; use kind "sea" for sea lanes and "river" for voyages on a river or a lake.`,
      );
  }

  // where the story puts a place is a hard constraint, like who borders whom
  for (const m of placeSettings(w)) error(m);

  // sea features: areas (reef, shoal) and lines (current, trench), all in the sea
  for (const [i, s] of w.seaFeatures.entries()) {
    const label = w.terrain
      ? `${s.type ?? 'feature'} "${s.name ?? ''}" (a terrain feature${s.path?.length ? ` starting at [${s.path[0].map(v => +v.toFixed(1))}]` : ''})`
      : `seaFeatures[${i}] "${s.name ?? ''}"`;
    if (!SEA_FEATURE_KINDS.includes(s.type)) {
      error(`${label}: unknown type "${s.type}". Use: ${SEA_FEATURE_KINDS.join(', ')}.`);
      continue;
    }
    const area = s.type === 'reef' || s.type === 'shoal';
    const ok = area
      ? Array.isArray(s.polygons) && s.polygons.length > 0 && s.polygons.every(p => okPoly(p))
      : okPoly(s.path, 2) && s.path.every(inFrame);
    if (!ok) {
      error(
        `${label}: ${area ? 'needs polygons (lists of >= 3 points)' : 'needs a path of >= 2 points inside the map'}.`,
      );
      continue;
    }
    const pts = area ? s.polygons.flat() : s.path;
    const onLand = pts.filter(p => T.inLand(p)).length / pts.length;
    // the map stops a sea feature at the coast; one that runs mostly over land is a plan error
    if (onLand > 0.2)
      error(
        `sea feature ${label}: ${(onLand * 100) | 0}% of it is on land. Keep currents, reefs, shoals and trenches in open water, along the coast the map actually has: move its path (in the terrain plan, its feature) out to sea.`,
      );
  }

  for (const m of regionOverlaps(w)) error(m);

  for (const e of offMapButDrawn(w))
    warn(
      `"${e.name}" is listed in meta.offMap (left off the map on purpose) but the map names it: remove it from offMap, or from the map.`,
    );
  if (w.meta.offMap !== undefined && !Array.isArray(w.meta.offMap))
    error('meta.offMap: a list of place names, or of { "name": ..., "reason": ... }.');
  // one name, one feature: the map writes a name once (an area or place keeps it, a line loses it)
  for (const [name, kinds] of duplicateNames(w))
    warn(
      `name "${name}" is used by ${kinds.join(' and ')}: the map writes it once (an area or a place keeps it over a range, river, route or current). Rename one, or leave the line feature unnamed.`,
    );

  const emptiness = emptyLand(w, T, F);
  // only a co-created map is asked to fill its blank land: by default the story decides what is named
  if (
    w.meta.creativity === 'cocreate' &&
    emptiness.largest &&
    emptiness.largest.radius > EMPTY_RADIUS * 1.4
  )
    warn(
      `large empty area around (${emptiness.largest.at.join(',')}): nothing named within ${emptiness.largest.radius.toFixed(0)} units. Add what the story and the geography justify (a town, a landmark, a route) with "proposal": true; never a region name only to fill space. Wild land may stay empty.`,
    );

  // Shape problems never block a build (they are judgement calls), but they are reported so the
  // model and the user see them: see analysis/shape.mjs.
  const shape = shapeReport(w);
  shape.warnings.forEach(warn);
  const measured = shape.metrics.filter(m => m.ok !== null);

  // the terrain plan (terrain-first worlds): see terrain/plan.mjs
  const terrain = validateTerrain(w);
  terrain.errors.forEach(error);
  terrain.warnings.forEach(warn);
  landIntegrity(w).forEach(error);

  const stats = {
    landmasses: w.land.length,
    islands: w.islands.length,
    nations: w.nations.length,
    cities: w.cities.length,
    rivers: w.rivers.length,
    ranges: w.mountains.length,
    biomes: w.biomes.length,
    landmarks: w.landmarks.length,
    routes: w.routes.length,
    emptyLand: `${emptiness.percent.toFixed(0)}%`,
    shape: `${measured.filter(m => m.ok).length}/${measured.length}`,
    size: `${F.W}x${F.H}`,
  };
  return { errors, warnings, stats };
}

export function formatReport({ errors, warnings }) {
  return [...errors.map(e => `ERROR: ${e}`), ...warnings.map(w => `warning: ${w}`)].join('\n');
}

/**
 * Names given to more than one feature: [name, ["region", "mountain range", ...]]. Case, accents and
 * spaces do not count. A city-state (a nation named like its own city) is one place, not a duplicate.
 */
export function duplicateNames(world) {
  const w = normalize(world);
  const key = s =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .trim()
      .toLowerCase();
  const cityState = n => w.cities.some(c => c.nation === n.id && key(c.name) === key(n.name));
  const groups = new Map();
  const add = (items, kind) => {
    for (const item of items) {
      const k = key(item.name);
      if (!k) continue;
      if (!groups.has(k)) groups.set(k, { name: item.name, kinds: [] });
      groups.get(k).kinds.push(kind);
    }
  };
  add(
    w.nations.filter(n => !cityState(n)),
    'nation',
  );
  add(w.cities, 'city');
  add(w.regions, 'region');
  add(w.seas, 'sea');
  add(w.lakes, 'lake');
  add(w.landmarks, 'landmark');
  add(w.mountains, 'mountain range');
  add(w.rivers, 'river');
  add(w.routes, 'route');
  add(w.seaFeatures, 'sea feature');
  return [...groups.values()].filter(g => g.kinds.length > 1).map(g => [g.name, g.kinds]);
}

/**
 * Two region names for much the same land: a region whose point lies inside another's area (rx, ry)
 * while being more than a quarter of its size. A small region inside a large one (a realm inside a
 * forest) is fine. Regions without rx and ry are not compared.
 * @returns {string[]} one message per pair
 */
export function regionOverlaps(w) {
  const sized = (w.regions ?? []).filter(r => r.rx > 0 && r.ry > 0);
  const inside = (r, p) => ((p.x - r.x) / r.rx) ** 2 + ((p.y - r.y) / r.ry) ** 2 <= 1;
  const out = [];
  for (let i = 0; i < sized.length; i++)
    for (let j = i + 1; j < sized.length; j++) {
      const [a, b] = [sized[i], sized[j]];
      if (!inside(a, b) && !inside(b, a)) continue;
      const ratio = Math.min(a.rx * a.ry, b.rx * b.ry) / Math.max(a.rx * a.ry, b.rx * b.ry);
      if (ratio > 0.25)
        out.push(
          `regions "${a.name}" and "${b.name}" name much the same land (one centre lies in the other's area, and it is more than a quarter of its size): keep one name for it, or make one a small part of the other (rx, ry a quarter of its area or less) and move it to that part.`,
        );
    }
  return out;
}

/** A point of land further than this from every named feature counts as "empty" (map units). */
const EMPTY_RADIUS = 9;

/**
 * Measures how much of the land is far from any named or drawn feature (cities, landmarks, labels,
 * rivers, ranges, lakes...). Maps that leave big blank interiors read as unfinished, so the share of
 * empty land is reported in the stats and the emptiest spot is reported as a warning.
 * @returns {{ percent: number, largest: { at: number[], radius: number } | null }}
 */
export function emptyLand(w, T, F) {
  const anchors = [
    ...w.cities.map(c => [c.x, c.y]),
    ...w.landmarks.map(l => [l.x, l.y]),
    ...w.regions.map(r => [r.x, r.y]),
    ...w.lakes.map(l => [l.x, l.y]),
    ...w.volcanoes.map(v => [v.x, v.y]),
    ...w.passes.map(p => [p.x, p.y]),
    ...[...w.rivers, ...w.mountains, ...w.routes].flatMap(f =>
      Array.isArray(f.path) ? f.path : [],
    ),
  ].filter(p => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]));
  if (!anchors.length) return { percent: 100, largest: null };
  let land = 0,
    empty = 0,
    largest = null;
  for (let y = 0.5; y < F.H; y += 1.5)
    for (let x = 0.5; x < F.W; x += 1.5) {
      if (!T.inLand([x, y])) continue;
      land++;
      const nearest = Math.min(...anchors.map(a => Math.hypot(a[0] - x, a[1] - y)));
      if (nearest > EMPTY_RADIUS) empty++;
      if (!largest || nearest > largest.radius)
        largest = { at: [Math.round(x), Math.round(y)], radius: nearest };
    }
  return { percent: land ? (100 * empty) / land : 0, largest };
}

const FOREST_TYPES = ['temperate_forest', 'boreal_forest', 'tropical_forest'];
const WHERE = {
  valley: 'in a valley',
  lake: 'on a lake',
  lakeshore: 'on a lake shore',
  river: 'on a river',
  coast: 'on the coast',
  mountain: 'on a mountain',
  forest: 'in a forest',
  plain: 'on open land',
  marsh: 'in a marsh',
};

/**
 * The places whose `setting` (where the story says they stand) the map contradicts: a town "in a
 * valley" on an open plain, a town "on the lake" on dry land, a lone mountain's halls far from any
 * mountain. Each message says what to change.
 * @returns {string[]}
 */
export function placeSettings(world) {
  const w = normalize(world);
  const T = makeLandTest(w);
  const out = [];
  const valleys = (w.terrain?.features ?? []).filter(
    f => f.type === 'valley' && f.path?.length >= 2,
  );
  const peaks = w.hills.filter(h => h.peak);
  const lakeDist = p =>
    Math.min(
      Infinity,
      ...w.lakes.map(l => {
        const k = Math.hypot((p[0] - l.x) / (l.rx || 1), (p[1] - l.y) / (l.ry || 1));
        return Math.max(0, k - 1) * Math.min(l.rx || 1, l.ry || 1);
      }),
    );
  const riverDist = p =>
    Math.min(
      Infinity,
      ...w.rivers.filter(r => r.name && r.path?.length > 1).map(r => distToPolyline(p, r.path)),
    );
  const mountainDist = p =>
    Math.min(
      Infinity,
      ...w.mountains
        .filter(m => m.path?.length > 1)
        .map(m => distToPolyline(p, m.path) - (m.width ?? 2) / 2),
      ...peaks.map(h => Math.hypot(p[0] - h.x, p[1] - h.y) - (h.rx ?? 2.5)),
    );
  const biomeAt = p =>
    [...w.biomes].reverse().find(b => b.polygon?.length > 2 && pointInPoly(p, b.polygon))?.type;
  const checks = {
    valley: p =>
      valleys.some(f => distToPolyline(p, f.path) <= (f.width ?? 4) / 2 + 0.5) ||
      'add a terrain "valley" feature whose path runs through it',
    lake: p => lakeDist(p) <= 0.3 || 'put it inside the lake (on the water)',
    lakeshore: p => lakeDist(p) <= 1.5 || 'put it on the lake shore, within 1.5 units of the water',
    river: p => riverDist(p) <= 1.5 || 'put it on the river bank, or route the river past it (via)',
    coast: p => T.coastDist(p) <= 1.5 || 'put it on the coast',
    mountain: p =>
      mountainDist(p) <= 1.5 ||
      'put it on the mountain (a range or a peak feature) or move the mountain to it',
    forest: p =>
      !w.biomes.length ||
      FOREST_TYPES.includes(biomeAt(p)) ||
      'put it inside a forest (a forest region, or a biome feature of forest around it)',
    marsh: p =>
      !w.biomes.length ||
      biomeAt(p) === 'wetland' ||
      'put it in a wetland (a biome feature of wetland)',
    plain: p => mountainDist(p) > 1.5 || 'move it off the mountains, onto open land',
  };
  for (const place of [...w.cities, ...w.landmarks]) {
    const s = place.setting;
    if (!s || !Number.isFinite(place.x) || !Number.isFinite(place.y)) continue;
    if (!SETTINGS.includes(s)) {
      out.push(`"${place.name}": unknown setting "${s}". Use: ${SETTINGS.join(', ')}.`);
      continue;
    }
    const ok = checks[s]([place.x, place.y]);
    if (ok !== true)
      out.push(`the story puts "${place.name}" ${WHERE[s]}, the map does not: ${ok}.`);
  }
  return out;
}
