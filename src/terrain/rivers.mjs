// Rivers of a terrain plan (T4): routed over the heightmap, then given meanders and deltas.
//
//   route    cheapest path on the grid from the source to the sea (or to `mouth`, or to the river it
//            flows `into`, or off the map where the land runs past the frame); climbing costs a lot and low ground is cheap, so rivers go round ranges
//            and settle in valleys and plains
//   meander  the routed line is smoothed and swings sideways with a wavelength and an amplitude that
//            vary along it, larger on flat lowland; it is pulled back wherever a swing would leave land
//   delta    the mouth of a river with a `delta` feature becomes a lobe of land (added to the field
//            before the coast is traced) crossed by `channels` distributaries
import { dist, resample, pointInPoly } from '../core/geometry.mjs';
import { fbm } from './height.mjs';

/** Chaikin corner cutting on an open line: both ends stay where they are. */
export function smoothLine(path, rounds = 2) {
  let pts = path;
  for (let r = 0; r < rounds; r++) {
    if (pts.length < 3) return pts;
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      out.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    out.push(pts.at(-1));
    pts = out;
  }
  return pts;
}

const MIN_HEAP = () => {
  const a = [];
  const up = i => {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  };
  const down = i => {
    for (;;) {
      const l = 2 * i + 1,
        r = l + 1;
      let m = i;
      if (l < a.length && a[l][0] < a[m][0]) m = l;
      if (r < a.length && a[r][0] < a[m][0]) m = r;
      if (m === i) break;
      [a[m], a[i]] = [a[i], a[m]];
      i = m;
    }
  };
  return {
    push(item) {
      a.push(item);
      up(a.length - 1);
    },
    pop() {
      const top = a[0],
        last = a.pop();
      if (a.length) {
        a[0] = last;
        down(0);
      }
      return top;
    },
    get size() {
      return a.length;
    },
  };
};

const STEPS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/**
 * Cheapest grid path from `from` to any cell for which `isTarget(index)` is true.
 * @returns {number[][] | null} cell centres in map units, source first
 */
export function route(field, from, isTarget) {
  const { w, h, cell, land, elev } = field;
  const index = ([x, y]) =>
    Math.min(h - 1, Math.max(0, Math.floor(y / cell))) * w +
    Math.min(w - 1, Math.max(0, Math.floor(x / cell)));
  const start = index(from);
  const cost = new Float64Array(w * h).fill(Infinity);
  const prev = new Int32Array(w * h).fill(-1);
  const heap = MIN_HEAP();
  cost[start] = 0;
  heap.push([0, start]);
  let end = -1;
  while (heap.size) {
    const [c, i] = heap.pop();
    if (c > cost[i]) continue;
    if (i !== start && isTarget(i)) {
      end = i;
      break;
    }
    const x = i % w,
      y = (i / w) | 0;
    for (const [dx, dy, len] of STEPS) {
      const nx = x + dx,
        ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      // through the sea only to reach a target (the mouth), never as a shortcut
      if (land[j] <= 0 && !isTarget(j)) continue;
      const climb = Math.max(0, elev[j] - elev[i]);
      // climbing is expensive; height itself only a little (a level term made rivers hug the coast,
      // the lowest land there is)
      const step = len * (1 + 60 * climb + 0.3 * elev[j]);
      if (c + step < cost[j]) {
        cost[j] = c + step;
        prev[j] = i;
        heap.push([c + step, j]);
      }
    }
  }
  if (end < 0) return null;
  const path = [];
  for (let i = end; i >= 0; i = prev[i]) path.push(field.point(i));
  return path.reverse();
}

/**
 * Smooths a routed line and adds meanders. `onLand(p)` keeps swings out of the sea; the first and
 * last points stay where they are.
 */
export function meander(path, { seed, onLand, flatness = () => 1, scale = 1, anchors = [] }) {
  const pts = wander(resample(smoothLine(path, 3), 0.25), seed + 2, onLand, anchors);
  if (pts.length < 6) return pts;
  const wave = fbm(seed, { octaves: 2, scale: 3 });
  const amp = fbm(seed + 1, { octaves: 2, scale: 4 });
  const total = pts.length;
  let phase = 0;
  const out = pts.map((p, i) => {
    if (i === 0 || i === total - 1) return p;
    const q = pts[Math.min(total - 1, i + 1)],
      o = pts[Math.max(0, i - 1)];
    const len = dist(o, q) || 1;
    const nrm = [-(q[1] - o[1]) / len, (q[0] - o[0]) / len];
    // wavelength and amplitude change every few units: real meanders are never a regular wave
    const wavelength = (3 + 2.2 * wave(p[0], p[1])) * scale;
    phase += (2 * Math.PI * 0.25) / wavelength;
    const along = i / total;
    const fade = Math.min(1, i / 8, (total - 1 - i) / 8); // no swing at the source or the mouth
    const a =
      scale *
      (0.55 + 0.8 * along) *
      (0.55 + 0.65 * Math.abs(amp(p[0], p[1]) + 0.35)) *
      flatness(p) *
      fade;
    let s = a * Math.sin(phase);
    let r = [p[0] + nrm[0] * s, p[1] + nrm[1] * s];
    while (!onLand(r) && Math.abs(s) > 0.05) {
      s *= 0.5;
      r = [p[0] + nrm[0] * s, p[1] + nrm[1] * s];
    }
    return r;
  });
  return smoothLine(out, 2).filter(
    (p, i, all) => i === 0 || i === all.length - 1 || dist(p, all[i - 1]) > 0.05,
  );
}

/** Centre of the coastal sea cell (sea with land next to it) nearest to p. */
export function nearestSea(field, p) {
  const { w, h, land } = field;
  let best = null,
    bd = Infinity;
  for (let i = 0; i < land.length; i++) {
    if (land[i] > 0) continue;
    const x = i % w,
      y = (i / w) | 0;
    const coastal =
      (x > 0 && land[i - 1] > 0) ||
      (x < w - 1 && land[i + 1] > 0) ||
      (y > 0 && land[i - w] > 0) ||
      (y < h - 1 && land[i + w] > 0);
    if (!coastal) continue;
    const d = dist(field.point(i), p);
    if (d < bd) [bd, best] = [d, field.point(i)];
  }
  return best ?? p;
}

/**
 * Long, slow bends: a grid route is the shortest way down, straighter than any river. Each point is
 * pushed sideways by low-frequency noise (up to ~3 units at a 9-unit scale), ends pinned.
 */
function wander(pts, seed, onLand, anchors = []) {
  if (pts.length < 8) return pts;
  const n = fbm(seed, { octaves: 2, scale: 9 });
  const total = pts.length;
  return pts.map((p, i) => {
    if (i === 0 || i === total - 1) return p;
    const q = pts[Math.min(total - 1, i + 2)],
      o = pts[Math.max(0, i - 2)];
    const len = dist(o, q) || 1;
    // the places the story puts on the river (its via points) stay on it: no drift near them
    const near = anchors.reduce((m, a) => Math.min(m, dist(p, a)), Infinity);
    const fade = Math.min(1, i / 12, (total - 1 - i) / 12, Math.max(0, near - 0.5) / 2);
    const s = 3.2 * n(p[0], p[1]) * fade;
    const r = [p[0] - ((q[1] - o[1]) / len) * s, p[1] + ((q[0] - o[0]) / len) * s];
    return onLand(r) ? r : p;
  });
}

/** Whether cell i lies on the frame's edge. */
const onEdge = (field, i) => {
  const x = i % field.w,
    y = (i / field.w) | 0;
  return x === 0 || y === 0 || x === field.w - 1 || y === field.h - 1;
};

/** p carried to the frame edge nearest to it (p itself when it is outside: clamped onto the edge). */
export function toFrame(field, [x, y]) {
  const W = field.w * field.cell,
    H = field.h * field.cell;
  if (x < 0 || y < 0 || x > W || y > H)
    return [Math.min(W, Math.max(0, x)), Math.min(H, Math.max(0, y))];
  const d = [x, W - x, y, H - y];
  const k = d.indexOf(Math.min(...d));
  return [k === 0 ? 0 : k === 1 ? W : x, k === 2 ? 0 : k === 3 ? H : y];
}

/** A mouth on or past the frame edge, over land: the river leaves the map there. */
const offMap = (field, p) => {
  const W = field.w * field.cell,
    H = field.h * field.cell,
    m = field.cell;
  const out = p[0] < m || p[1] < m || p[0] > W - m || p[1] > H - m;
  return out && field.land[cellOf(field, toFrame(field, p))] > 0;
};

/** Index of the field cell under p. */
export const cellOf = (field, [x, y]) =>
  Math.min(field.h - 1, Math.max(0, Math.floor(y / field.cell))) * field.w +
  Math.min(field.w - 1, Math.max(0, Math.floor(x / field.cell)));

/** Points of a path that are inside any of the polygons. */
export const insideAny = (polys, p) => polys.some(poly => pointInPoly(p, poly));

const round = v => Math.round(v * 100) / 100;
const TARGET_SINUOSITY = 1.32;
const sinuosity = p => pathLength(p) / (dist(p[0], p.at(-1)) || 1);
const pathLength = p => p.slice(1).reduce((sum, q, i) => sum + dist(p[i], q), 0);

/** The point `d` units before the end of a path, and the index of the segment it is on. */
function backFromEnd(path, d) {
  let left = d;
  for (let i = path.length - 1; i > 0; i--) {
    const seg = dist(path[i - 1], path[i]);
    if (seg >= left) {
      const t = 1 - left / seg;
      const p = [
        path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t,
        path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t,
      ];
      return { p, i };
    }
    left -= seg;
  }
  return { p: path[0], i: 0 };
}

/** Rivers parents first, so a tributary can end on the line of the river it joins. */
function byParent(rivers) {
  const done = new Set(),
    out = [];
  const visit = (r, depth = 0) => {
    if (done.has(r.name) || depth > rivers.length) return;
    const parent = r.into && rivers.find(o => o.name === r.into);
    if (parent) visit(parent, depth + 1);
    done.add(r.name);
    out.push(r);
  };
  rivers.forEach(r => visit(r));
  return out;
}

/** Whether p lies inside a lake feature's ellipse scaled by k (size, or rx/ry when the plan gives them). */
export function inLakeFeature(f, p, k = 1) {
  const rx = (Number.isFinite(f.rx) ? f.rx : (f.size ?? 1.5)) * k,
    ry = (Number.isFinite(f.ry) ? f.ry : (f.size ?? 1.5)) * k;
  return ((p[0] - f.at[0]) / rx) ** 2 + ((p[1] - f.at[1]) / ry) ** 2 <= 1;
}

/** The lake feature a plan river ends in: named by `into`, or holding its `mouth`. */
export function lakeOf(plan, r) {
  const lakes = (plan.features ?? []).filter(f => f.type === 'lake' && f.at);
  if (r.into) return lakes.find(f => f.name && f.name === r.into) ?? null;
  if (!r.mouth) return null;
  return lakes.find(f => inLakeFeature(f, r.mouth, 1.2)) ?? null;
}

/**
 * Routes every river of the plan over the field and grows delta lobes into `field.land` (call it
 * before the coast is traced). Returns the routed lines, still unmeandered, and the warnings.
 */
export function routeRivers(field, plan, { lobes = true } = {}) {
  const warnings = [];
  const deltas = Object.fromEntries(
    (plan.features ?? []).filter(f => f.type === 'delta').map(f => [f.river, f]),
  );
  const routed = [];
  for (let r of byParent(plan.rivers ?? [])) {
    if (field.land[cellOf(field, r.source)] <= 0) {
      warnings.push(`river "${r.name}": its source [${r.source}] is in the sea; it was skipped.`);
      continue;
    }
    let isTarget = i => field.land[i] <= 0;
    const parent = r.into && routed.find(o => o.name === r.into);
    const lake = lakeOf(plan, r);
    if (parent) {
      const near = new Set(parent.path.map(q => cellOf(field, q)));
      isTarget = i => near.has(i);
    } else if (lake) {
      // a river that ends in a lake (`into` names it, or `mouth` is inside it) ends there and
      // nowhere else: an endorheic river never reaches the sea
      isTarget = i => inLakeFeature(lake, field.point(i), 0.6);
      r = { ...r, lake: lake.at };
    } else if (r.mouth && offMap(field, r.mouth)) {
      // a mouth past the frame over land (a map cut out of a continent): the river runs off the map
      // there and reaches its sea (or its lake) beyond it
      const exit = toFrame(field, r.mouth);
      isTarget = i => field.land[i] > 0 && onEdge(field, i) && dist(field.point(i), exit) <= 4;
    } else if (r.mouth) {
      // the mouth the plan asks for may sit a little inland or offshore of the generated coast:
      // aim at the coastal sea nearest to it
      const sea = nearestSea(field, r.mouth);
      isTarget = i => field.land[i] <= 0 && dist(field.point(i), sea) <= 1.5;
    }
    // `via`: places the story says the river passes (a city on its bank, a confluence), in order
    let start = r.source,
      head = [];
    for (const v of r.via ?? []) {
      if (field.land[cellOf(field, v)] <= 0) {
        warnings.push(`river "${r.name}": via point [${v}] is in the sea; it was ignored.`);
        continue;
      }
      const leg = route(field, start, i => dist(field.point(i), v) <= 0.6);
      if (!leg) {
        warnings.push(`river "${r.name}": no way from [${start}] to its via point [${v}].`);
        continue;
      }
      head = [...head, ...(head.length ? leg.slice(1) : leg)];
      start = leg.at(-1);
    }
    let path = route(field, start, isTarget);
    if (!path && r.lake) {
      warnings.push(
        `river "${r.name}": no way over land from [${start}] to its lake at [${r.lake}]; it was skipped rather than sent to the sea.`,
      );
      continue;
    }
    if (!path && (r.mouth || parent)) path = route(field, start, i => field.land[i] <= 0);
    // no sea within reach (the land runs past the frame): the river leaves the map at the edge
    // that is cheapest to reach
    if (!path && !parent) path = route(field, start, i => field.land[i] > 0 && onEdge(field, i));
    if (path && head.length) path = [...head, ...path.slice(1)];
    if (!path) {
      warnings.push(`river "${r.name}": no way to the sea from [${r.source}].`);
      continue;
    }
    const entry = { ...r, path, parent: parent?.name ?? null };
    const last = cellOf(field, path.at(-1));
    if (!parent && !r.lake && field.land[last] > 0 && onEdge(field, last))
      entry.exit = toFrame(field, path.at(-1));
    if (deltas[r.name] && !parent) {
      if (lobes) growLobe(field, entry, deltas[r.name]);
      else deltaToSea(field, entry, deltas[r.name]); // a kept coast already has its delta's land
    }
    routed.push(entry);
  }
  return { routed, warnings };
}

/**
 * The delta fan of a river whose mouth land already exists (a kept coast): it opens the way the river
 * flows over its last units, not towards whatever sea is nearest (that may be another coast).
 */
function deltaToSea(field, river, delta) {
  const path = river.path;
  const c =
    path[
      Math.max(
        0,
        path.findLastIndex(q => field.land[cellOf(field, q)] > 0),
      )
    ];
  const back = backFromEnd(path, 6).p;
  const dx = c[0] - back[0],
    dy = c[1] - back[1];
  const len = Math.hypot(dx, dy) || 1;
  river.delta = {
    at: c,
    dir: [dx / len, dy / len],
    width: delta.width ?? 3,
    channels: delta.channels ?? 5,
  };
}

/** A fan of land at the mouth, as wide as the delta, so the distributaries have land to cross. */
function growLobe(field, river, delta) {
  const width = delta.width ?? 3;
  const path = river.path;
  const coast = path.findLastIndex(q => field.land[cellOf(field, q)] > 0);
  const c = path[Math.max(0, coast)];
  // the fan opens towards the open sea around the mouth, whatever way the river came from
  let sx = 0,
    sy = 0;
  for (let i = 0; i < field.land.length; i++) {
    if (field.land[i] > 0) continue;
    const p = field.point(i);
    const d = dist(p, c);
    if (d > 0 && d <= 4) [sx, sy] = [sx + (p[0] - c[0]) / d, sy + (p[1] - c[1]) / d];
  }
  const len = Math.hypot(sx, sy) || 1;
  const dir = [sx / len, sy / len];
  const reach = width * 1.4;
  for (let i = 0; i < field.land.length; i++) {
    const p = field.point(i);
    const v = [p[0] - c[0], p[1] - c[1]];
    const along = v[0] * dir[0] + v[1] * dir[1];
    if (along < -width || along > reach) continue;
    const across = Math.abs(v[0] * -dir[1] + v[1] * dir[0]);
    // the fan widens towards the sea and is rounded at its front
    const half = width * (0.45 + 0.45 * Math.max(0, along / reach));
    const value =
      0.5 * (1 - across / half) - 0.5 * Math.max(0, (along - 0.7 * reach) / (0.3 * reach));
    if (value > field.land[i]) field.land[i] = value;
  }
  river.delta = { at: c, dir, width, channels: delta.channels ?? 5 };
}

/**
 * Meanders the routed rivers and splits delta mouths into channels. `onLand` decides where swings
 * may go (the traced coast). Returns world.json rivers[]: distributaries have no name and carry
 * `delta` (the river they belong to).
 */
export function finishRivers(field, routed, { seed, onLand }) {
  const flat = p => Math.max(0.45, 1 - 1.4 * field.elev[cellOf(field, p)]);
  const done = {};
  const out = [];
  routed.forEach((r, k) => {
    // lowland rivers meander (sinuosity ≥ 1.3 for those over 12 units): if one comes out
    // straighter, its meanders are drawn again with more amplitude
    const ends = line => {
      if (r.parent && done[r.parent])
        return [...line.slice(0, -1), nearestPointOn(done[r.parent], line.at(-1))];
      if (r.lake) return [...line.slice(0, -1), r.lake];
      if (r.exit) return [...line.slice(0, -1), r.exit];
      return reachSea(line, onLand);
    };
    let path;
    for (let boost = 1, tries = 0; tries < 6; tries++, boost *= 1.25) {
      path = ends(
        meander(r.path, {
          seed: seed + 4000 + k * 17,
          onLand,
          flatness: flat,
          scale: (r.major ? 1.2 : 1) * boost,
          anchors: r.via ?? [],
        }),
      );
      if (dist(path[0], path.at(-1)) < 6 || sinuosity(path) >= TARGET_SINUOSITY) break;
    }
    const fan = r.delta && deltaChannels(path, r.delta, { seed: seed + 5000 + k, onLand });
    if (fan) path = [...path.slice(0, fan.split + 1), ...fan.main];
    done[r.name] = path;
    out.push({ name: r.name, major: !!r.major, path: path.map(q => q.map(round)) });
    for (const c of fan ? fan.others : [])
      out.push({ name: '', major: false, delta: r.name, path: c.map(q => q.map(round)) });
  });
  return out;
}

/**
 * The traced coast is smoothed, so the sea cell a river was routed to can sit just inside it: carry
 * the river on to the nearest water, in the direction closest to the one it was flowing in.
 */
export function reachSea(path, onLand) {
  if (path.length < 2 || !onLand(path.at(-1))) return path;
  const end = path.at(-1),
    from = path.at(-2);
  const flow = Math.atan2(end[1] - from[1], end[0] - from[0]);
  for (const reach of [0.5, 1, 1.5, 2, 3]) {
    let best = null;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 2 * Math.PI;
      const q = [end[0] + Math.cos(a) * reach, end[1] + Math.sin(a) * reach];
      const turn = Math.abs(Math.atan2(Math.sin(a - flow), Math.cos(a - flow)));
      if (!onLand(q) && (!best || turn < best.turn)) best = { q, turn };
    }
    if (best) return [...path, best.q];
  }
  return path;
}

/** The point of a path nearest to p (on its segments, not only its vertices). */
export function nearestPointOn(path, p) {
  let best = path[0],
    bd = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const [a, b] = [path[i], path[i + 1]];
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const t = Math.max(
      0,
      Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)),
    );
    const q = [a[0] + t * dx, a[1] + t * dy];
    const d = dist(p, q);
    if (d < bd) [bd, best] = [d, q];
  }
  return best;
}

/**
 * Distributaries fanning out from a point a little upstream of the coast. The middle one continues
 * the river (`main`), the others are separate lines (`others`); all end in the sea, near the river's
 * own mouth: a channel that finds water on another coast (across a cape) is no distributary.
 */
function deltaChannels(path, delta, { seed, onLand }) {
  const { p: start, i: split } = backFromEnd(
    path,
    Math.min(pathLength(path) * 0.4, delta.width * 2 + 1),
  );
  const n = Math.max(2, delta.channels);
  const base = Math.atan2(delta.dir[1], delta.dir[0]);
  const spread = (100 * Math.PI) / 180;
  const lines = [];
  for (let k = 0; k < n; k++) {
    const angle = base + (k / (n - 1) - 0.5) * spread;
    const bend = fbm(seed + k, { octaves: 2, scale: 2 });
    const line = [start];
    let p = start,
      wet = 0;
    // a channel swings around its heading (it does not drift off it): a long one, on a wide delta
    // plain, still winds instead of running as a straight cut to the sea
    for (let step = 0, max = (delta.width * 2.5) / 0.25; step < max && wet < 2; step++) {
      const a = angle + 0.75 * bend(p[0], p[1]) + 0.45 * Math.sin(step / 5 + k);
      p = [p[0] + Math.cos(a) * 0.25, p[1] + Math.sin(a) * 0.25];
      line.push(p);
      if (!onLand(p)) wet++;
    }
    // a channel that never reaches the sea, or reaches it far from the mouth, is dropped
    if (wet && dist(p, path.at(-1)) <= delta.width * 1.6) lines.push(smoothLine(line, 2));
  }
  if (!lines.length) return null;
  const mid = Math.floor(lines.length / 2);
  return {
    split: Math.max(0, split - 1),
    main: lines[mid],
    others: lines.filter((_, k) => k !== mid),
  };
}
