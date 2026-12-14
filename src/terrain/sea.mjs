// Sea features of a terrain plan (T6): reefs, shoals, currents and trenches.
//
// They are what makes isolation visible: a coast ringed by reefs, a strait full of shoals, a current
// that carries ships away. The plan types become world.json `seaFeatures[]`:
//
//   reef_belt -> { type: 'reef',    name, polygons }  a broken band of sea at `distance` from a mass
//                                                     (`around`) or along a `path`, `width` wide;
//                                                     `channel` cuts one passage, `gaps: false` closes the rest
//   shoal     -> { type: 'shoal',   name, polygons }  a sandbank: a noisy blob of `size` at `at`
//   current   -> { type: 'current', name, path, width }  flow lines, drawn with arrows on the map
//   trench    -> { type: 'trench',  name, path, width }  a band of dark, deep water
//
// Reefs and shoals are traced from the heightmap grid like the coast, and only cover sea cells.
import { marchingSquares, chaikin, simplifyRing } from '../core/contour.mjs';
import {
  pointInPoly,
  polyArea,
  dist,
  distToPolyline,
  resample,
  bounds,
} from '../core/geometry.mjs';
import { fbm } from './height.mjs';
import { smoothLine } from './rivers.mjs';

/** Plan type -> world.json type. */
export const SEA_KIND = { reef_belt: 'reef', shoal: 'shoal', current: 'current', trench: 'trench' };

const round = v => Math.round(v * 100) / 100;

/**
 * @param {object} field  height field (after deltas)
 * @param {object} plan   terrain plan
 * @param {object[]} land generated land[] (ids are mass ids)
 * @param {number} seed
 * @returns {{ seaFeatures: object[], warnings: string[] }}
 */
export function generateSea(field, plan, land, seed) {
  const seaFeatures = [],
    warnings = [];
  (plan.features ?? []).forEach((f, k) => {
    const type = SEA_KIND[f.type];
    if (!type) return;
    const s = seed + 9000 + k * 37;
    const base = { type, name: f.name ?? '' };
    if (type === 'current' || type === 'trench') {
      seaFeatures.push({
        ...base,
        ...(type === 'current' && f.temperature ? { temperature: f.temperature } : {}),
        path: flowPath(f.path, s),
        width: f.width ?? (type === 'trench' ? 1.6 : 1),
      });
      return;
    }
    const polygons = type === 'reef' ? reefBand(field, f, land, s) : shoalBlob(field, f, s);
    if (!polygons.length) {
      warnings.push(`${f.type} "${f.name ?? k}": no open sea where it was placed; nothing drawn.`);
      return;
    }
    seaFeatures.push({ ...base, polygons });
  });
  return { seaFeatures, warnings };
}

/** A current or a trench follows its path with slow bends, never a ruled line. */
function flowPath(path, seed) {
  const nx = fbm(seed, { octaves: 2, scale: 8 }),
    ny = fbm(seed + 1, { octaves: 2, scale: 8 });
  const pts = resample(path, 1);
  return smoothLine(
    pts.map(([x, y], i) => {
      const pin = i === 0 || i === pts.length - 1 ? 0.3 : 1.2;
      return [x + pin * nx(x, y), y + pin * ny(x, y)];
    }),
    2,
  ).map(([x, y]) => [round(x), round(y)]);
}

/** Sea cells at `distance` (± width/2) from the named mass, or along the path; broken by noise. */
function reefBand(field, f, land, seed) {
  const { w, h, cell } = field;
  const d = f.distance ?? 1.5,
    half = (f.width ?? 0.8) / 2;
  const edge = fbm(seed, { octaves: 3, scale: 2.5 }),
    gaps = fbm(seed + 2, { octaves: 2, scale: 4 });
  // a navigable channel: the belt is cut open along its path (and, with gaps: false, only there)
  const channel = f.channel?.length >= 2 ? resample(f.channel, 0.25) : null,
    channelHalf = (f.channelWidth ?? 1) / 2;
  let distance;
  if (f.around) {
    const polys = land.filter(l => l.id === f.around).map(l => l.polygon);
    if (!polys.length) return [];
    distance = distanceTo(field, polys);
  } else {
    const path = resample(f.path, 0.5);
    distance = i => distToPolyline(field.point(i), path);
  }
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (field.land[i] > 0) continue;
    const [x, y] = field.point(i);
    if (f.gaps !== false && gaps(x, y) < -0.32) continue; // passages through the reef
    if (channel && distToPolyline([x, y], channel) < channelHalf) continue;
    if (Math.abs(distance(i) - d) < half * (1 + 0.6 * edge(x, y))) mask[i] = 1;
  }
  return trace(mask, w, h, cell, 0.3);
}

/** A sandbank: sea cells within `size` of `at`, with a ragged edge. */
function shoalBlob(field, f, seed) {
  const { w, h, cell } = field;
  const r = f.size ?? 2;
  const edge = fbm(seed, { octaves: 3, scale: Math.max(1, r * 0.8) });
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (field.land[i] > 0) continue;
    const p = field.point(i);
    if (dist(p, f.at) + 0.45 * r * edge(p[0], p[1]) < r) mask[i] = 1;
  }
  return trace(mask, w, h, cell, 0.2);
}

/** Grid distance (map units) from the cells inside the polygons, by a two-pass chamfer transform. */
function distanceTo(field, polys) {
  const { w, h, cell } = field;
  const D = new Float32Array(w * h).fill(Infinity);
  for (const poly of polys) {
    const b = bounds(poly);
    for (let y = Math.max(0, Math.floor(b.y0 / cell)); y <= Math.min(h - 1, b.y1 / cell); y++)
      for (let x = Math.max(0, Math.floor(b.x0 / cell)); x <= Math.min(w - 1, b.x1 / cell); x++)
        if (pointInPoly(field.point(y * w + x), poly)) D[y * w + x] = 0;
  }
  const a = cell,
    b = cell * Math.SQRT2;
  const relax = (i, j, c) => {
    if (D[j] + c < D[i]) D[i] = D[j] + c;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x > 0) relax(i, i - 1, a);
      if (y > 0) {
        relax(i, i - w, a);
        if (x > 0) relax(i, i - w - 1, b);
        if (x < w - 1) relax(i, i - w + 1, b);
      }
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (x < w - 1) relax(i, i + 1, a);
      if (y < h - 1) {
        relax(i, i + w, a);
        if (x < w - 1) relax(i, i + w + 1, b);
        if (x > 0) relax(i, i + w - 1, b);
      }
    }
  return i => D[i];
}

function trace(mask, w, h, cell, minArea) {
  return marchingSquares(mask, w, h, cell)
    .map(ring => simplifyRing(chaikin(chaikin(ring)), 0.05).map(([x, y]) => [round(x), round(y)]))
    .filter(p => p.length >= 3 && polyArea(p) >= minArea);
}
