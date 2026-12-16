// Deterministic repairs, applied before the validator's report is sent back to the language model.
// Small numeric slips (a vertex 0.2 units off, a port city a hair offshore) are common in LLM output;
// fixing them in code is free, instant and exact, and leaves the model only the problems that need judgement.
import { dist, pointInPoly, resample } from '../core/geometry.mjs';
import { frameOf, normalize } from '../core/schema.mjs';
import { makeLandTest } from './validate.mjs';

const SNAP_DISTANCE = 0.35; // nation vertices closer than this are treated as the same border point
const MAX_CITY_NUDGE = 3; // how far (map units) a city in the sea may be moved onto land
const ROUTE_END_OK = 0.3; // a route end this close to a place already reaches it
const ROUTE_SNAP = 3.5; // a route end this close to a place is meant to reach it
const ROUTE_MOVE = 1; // closer than this the end point moves; farther, a last leg is added
const EDGE = 1; // a route end this close to the map edge leaves the map on purpose
const EDGE_NEAR = 3; // a route end this close to the edge, with no place near, is meant to leave the map
const ON_RIVER = 2.5; // a river-route point this close to a river is on it
const TO_RIVER = 7; // a dangling land-route end runs on (forward) to a named river this close: a ford, a ferry
const NEAR_CITY = 1.4; // a landmark closer than this to a city crowds out the city's name
const NEAR_LANDMARK = 1.1; // two landmark symbols closer than this overlap

/** @returns {{ world: import('../core/schema.mjs').World, notes: string[] }} */
export function autofix(input) {
  const world = normalize(input);
  const notes = [];

  const snapped = snapSharedVertices(world.nations);
  if (snapped) notes.push(`snapped ${snapped} nation vertices to shared coordinates`);

  for (const city of moveCitiesOntoLand(world)) notes.push(`moved city "${city}" onto land`);

  for (const hill of moveHillsOntoLand(world)) notes.push(`moved hill "${hill}" onto land`);

  // landmarks move first, so the route ends joined to them below follow them
  const spread = spreadLandmarks(world);
  if (spread.length)
    notes.push(`moved ${spread.length} landmark(s) off a crowded spot: ${spread.join(', ')}`);

  for (const r of snapRouteEnds(world)) notes.push(`joined the end of route "${r}" to its place`);

  for (const r of followRivers(world)) notes.push(`laid river route "${r}" along its river`);

  for (const n of world.nations) if (!n.status) n.status = 'sovereign';
  for (const c of world.cities) if (!c.id) c.id = c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return { world, notes };
}

/** Neighbouring nations must share exact vertices, or borders leave slivers and overlaps. */
function snapSharedVertices(nations) {
  const seen = [];
  let snapped = 0;
  for (const nation of nations)
    for (const p of nation.polygon || []) {
      const near = seen.find(q => dist(p, q) < SNAP_DISTANCE && (p[0] !== q[0] || p[1] !== q[1]));
      if (near) {
        p[0] = near[0];
        p[1] = near[1];
        snapped++;
      } else if (!seen.some(q => q[0] === p[0] && q[1] === p[1])) seen.push(p);
    }
  return snapped;
}

/**
 * A hill the model set where the drawn coast leaves sea (the terrain generator carved a bay there) would
 * be dropped by the renderer. It moves to the nearest point at least a little way inland.
 * @returns {string[]} the hills moved
 */
function moveHillsOntoLand(world) {
  const land = makeLandTest(world);
  const moved = [];
  for (const [i, hill] of world.hills.entries()) {
    const inland = Math.min(1, Math.max(hill.rx ?? 1, hill.ry ?? 1) * 0.6);
    const ok = q => land.inLand(q) && land.coastDist(q) >= inland;
    if (ok([hill.x, hill.y])) continue;
    let best = null;
    for (let r = 0.3; r <= MAX_CITY_NUDGE && !best; r += 0.3)
      for (let a = 0; a < 24; a++) {
        const q = [
          hill.x + r * Math.cos((a * Math.PI) / 12),
          hill.y + r * Math.sin((a * Math.PI) / 12),
        ];
        if (ok(q)) {
          best = q;
          break;
        }
      }
    if (best) {
      hill.x = +best[0].toFixed(2);
      hill.y = +best[1].toFixed(2);
      moved.push(hill.name || `hills[${i}]`);
    }
  }
  return moved;
}

/** Moves each city that sits in the sea to the nearest land point inside its own nation (spiral search). */
function moveCitiesOntoLand(world) {
  const land = makeLandTest(world);
  const moved = [];
  for (const city of world.cities) {
    if (land.inLand([city.x, city.y])) continue;
    const nation = world.nations.find(n => n.id === city.nation);
    const acceptable = q => land.inLand(q) && (!nation || pointInPoly(q, nation.polygon));
    let best = null;
    for (let r = 0.3; r <= MAX_CITY_NUDGE && !best; r += 0.3)
      for (let a = 0; a < 24; a++) {
        const q = [
          city.x + r * Math.cos((a * Math.PI) / 12),
          city.y + r * Math.sin((a * Math.PI) / 12),
        ];
        if (acceptable(q)) {
          best = q;
          break;
        }
      }
    if (best) {
      city.x = +best[0].toFixed(2);
      city.y = +best[1].toFixed(2);
      moved.push(city.name);
    }
  }
  return moved;
}

/**
 * The nearest point of a named river ahead of a route end that stops in open land (within TO_RIVER,
 * no more than 60° off its course): roads run on to the river they cross or follow; otherwise null.
 */
function toRiver(from, p, world) {
  const course = Math.atan2(p[1] - from[1], p[0] - from[0]);
  let best = null;
  for (const river of world.rivers ?? []) {
    if (!river.name || !(river.path?.length > 1)) continue;
    for (let k = 0; k < river.path.length - 1; k++) {
      // the nearest point of this stretch of the river
      const [a, b] = [river.path[k], river.path[k + 1]];
      const len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
      const t = Math.max(
        0,
        Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len2),
      );
      const q = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      const d = dist(p, q);
      if (d > TO_RIVER || (best && d >= best.d)) continue;
      const turn = Math.atan2(q[1] - p[1], q[0] - p[0]) - course;
      if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > Math.PI / 3) continue;
      best = { q, d };
    }
  }
  return best && [+best.q[0].toFixed(2), +best.q[1].toFixed(2)];
}

/**
 * Where the line from `from` through the route end `p` meets the map edge, when that is at most
 * 1.5 EDGE_NEAR beyond `p` (a slanting course) and `p` is within EDGE_NEAR of the edge; otherwise null.
 */
function toEdge(from, p, F) {
  const near = Math.min(p[0], p[1], F.W - p[0], F.H - p[1]);
  if (near > EDGE_NEAR) return null;
  const dx = p[0] - from[0],
    dy = p[1] - from[1];
  const ts = [
    dx < 0 ? -p[0] / dx : dx > 0 ? (F.W - p[0]) / dx : Infinity,
    dy < 0 ? -p[1] / dy : dy > 0 ? (F.H - p[1]) / dy : Infinity,
  ];
  const t = Math.min(...ts);
  if (!Number.isFinite(t) || Math.hypot(dx * t, dy * t) > EDGE_NEAR * 1.5) return null;
  return [+(p[0] + dx * t).toFixed(2), +(p[1] + dy * t).toFixed(2)];
}

/**
 * A route that stops short of a city or a landmark reads as going nowhere. Each end within ROUTE_SNAP
 * of a named place is joined to it: moved onto it when close, or given a last leg when farther, so
 * the drawn course is kept. Ends at the map edge (routes that leave the map) are left alone; an end
 * a little short of the edge, with no place near, is carried on to it (a voyage "to Bristol" that
 * stops 2 units inside the frame reads as stopping at sea).
 * @returns {string[]} the routes that changed
 */
export function snapRouteEnds(world) {
  const F = frameOf(world);
  const places = [...world.cities, ...world.landmarks].filter(
    p => p.name && Number.isFinite(p.x) && Number.isFinite(p.y),
  );
  const changed = [];
  for (const [i, r] of world.routes.entries()) {
    if (!Array.isArray(r.path) || r.path.length < 2) continue;
    let moved = false,
      first = null;
    for (const head of [true, false]) {
      const end = head ? 0 : r.path.length - 1;
      const p = r.path[end];
      if (p[0] < EDGE || p[1] < EDGE || p[0] > F.W - EDGE || p[1] > F.H - EDGE) continue;
      let best = null;
      for (const q of places) {
        const d = dist(p, [q.x, q.y]);
        if (!best || d < best.d) best = { q, d };
      }
      if (!best || best.d > ROUTE_SNAP || best.q === first) {
        const out =
          toEdge(r.path[head ? 1 : end - 1], p, F) ??
          (['road', 'trail', undefined].includes(r.kind) &&
            toRiver(r.path[head ? 1 : end - 1], p, world));
        if (out && (!best || best.d > ROUTE_END_OK)) {
          if (head) r.path.unshift(out);
          else r.path.push(out);
          moved = true;
        }
        continue;
      }
      first = best.q; // both ends never join the same place
      if (best.d <= ROUTE_END_OK) continue;
      const at = [best.q.x, best.q.y];
      if (best.d < ROUTE_MOVE) r.path[end] = at;
      else if (head) r.path.unshift(at);
      else r.path.push(at);
      moved = true;
    }
    if (moved) changed.push(r.name || `#${i}`);
  }
  return changed;
}

/** The vertex of the drawn rivers nearest to p: { river, k, d }. */
function nearestRiverVertex(rivers, p) {
  let best = null;
  for (const river of rivers)
    river.path.forEach((q, k) => {
      const d = dist(p, q);
      if (!best || d < best.d) best = { river, k, d };
    });
  return best;
}

/**
 * A river route (a voyage by boat, raft or barrel) is drawn by the model as a few straight legs, but
 * the river the code drew meanders: each leg whose two ends lie on the same river follows that river
 * between them. Legs across a lake, or between two rivers, stay straight.
 */
export function followRivers(world) {
  const rivers = (world.rivers ?? []).filter(r => r.path?.length > 1);
  const changed = [];
  if (!rivers.length) return changed;
  for (const [i, r] of world.routes.entries()) {
    if (r.kind !== 'river' || !Array.isArray(r.path) || r.path.length < 2) continue;
    const out = [r.path[0]];
    let moved = false;
    for (let k = 0; k < r.path.length - 1; k++) {
      const [a, b] = [r.path[k], r.path[k + 1]];
      const [na, nb] = [nearestRiverVertex(rivers, a), nearestRiverVertex(rivers, b)];
      if (
        na.river === nb.river &&
        na.d <= ON_RIVER &&
        nb.d <= ON_RIVER &&
        Math.abs(na.k - nb.k) > 1
      ) {
        const [lo, hi] = [Math.min(na.k, nb.k), Math.max(na.k, nb.k)];
        let stretch = resample(na.river.path.slice(lo, hi + 1), 0.8);
        if (na.k > nb.k) stretch = stretch.reverse();
        out.push(...stretch.slice(1, -1).map(q => q.map(v => Math.round(v * 100) / 100)));
        moved = true;
      }
      out.push(b);
    }
    if (moved) {
      r.path = out;
      changed.push(r.name || `#${i}`);
    }
  }
  return changed;
}

/**
 * Landmarks heaped on a city (the bridge, the stilts and the wreck of a lake town) leave no room for
 * the city's name, and symbols on one spot hide each other: each is pushed straight out from what it
 * crowds, to just past the limit. Cities keep their place: they are the story's anchors.
 */
export function spreadLandmarks(world) {
  const moved = new Set();
  const cities = world.cities.filter(c => Number.isFinite(c.x) && Number.isFinite(c.y));
  const marks = world.landmarks.filter(l => Number.isFinite(l.x) && Number.isFinite(l.y));
  for (let round = 0; round < 4; round++) {
    let changed = false;
    marks.forEach((l, i) => {
      const others = [
        ...cities.map(c => [c, NEAR_CITY]),
        ...marks.filter((_, j) => j < i).map(m => [m, NEAR_LANDMARK]),
      ];
      for (const [o, limit] of others) {
        const d = dist([l.x, l.y], [o.x, o.y]);
        if (d >= limit) continue;
        // straight out from the crowded spot; from the same point, out to the east
        const [ux, uy] = d > 1e-6 ? [(l.x - o.x) / d, (l.y - o.y) / d] : [1, 0];
        l.x = Math.round((o.x + ux * (limit + 0.05)) * 100) / 100;
        l.y = Math.round((o.y + uy * (limit + 0.05)) * 100) / 100;
        moved.add(l.name || 'unnamed');
        changed = true;
      }
    });
    if (!changed) break;
  }
  return [...moved];
}
