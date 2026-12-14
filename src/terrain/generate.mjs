// Terrain plan -> world.json geometry. Deterministic for a given plan and seed.
//
// Owns land[] and mountains[] (T2); rivers, lakes, biomes and sea features are added by later tasks
// (docs/design/terrain-first.md). Nations, cities, routes and labels are left untouched: territories
// may extend past the coast, and autofix moves a city that ends up in the sea onto the nearest land.
import { frameOf, normalize, seedOf } from '../core/schema.mjs';
import { pointInPoly, polyArea, resample } from '../core/geometry.mjs';
import { coastFromMask } from '../analysis/base-image.mjs';
import { heightField, fbm, massSpine } from './height.mjs';

/** Coastline detail: the same simplification as a traced base image. */
const COAST = { minArea: 0.15, tolerance: 0.06 };

/**
 * @param {object} world  a world with a `terrain` plan
 * @param {{ res?: number }} [options]  heightmap cells per map unit (4 = a quarter-unit grid)
 * @returns {{ world: object, field: ReturnType<typeof heightField> }}
 */
export function generateTerrain(world, { res = 4 } = {}) {
  const w = normalize(structuredClone(world));
  if (!w.terrain) throw new Error('This world has no terrain plan (the "terrain" key).');
  const F = frameOf(w);
  const seed = seedOf(w);
  const field = heightField(w.terrain, F, { res, seed });

  const mask = new Uint8Array(field.w * field.h);
  for (let i = 0; i < mask.length; i++) mask[i] = field.land[i] > 0 ? 1 : 0;
  const { polygons } = coastFromMask(mask, field.w, field.h, F, { ...COAST, field: field.land });
  w.land = nameLand(polygons, w.terrain.masses, seed);
  w.islands = [];
  w.mountains = rangesToMountains(w.terrain.ranges ?? [], seed);
  return { world: w, field };
}

/** Each polygon takes the id and name of the mass whose spine it holds; the rest are islets. */
function nameLand(polygons, masses, seed) {
  polygons.sort((a, b) => polyArea(b) - polyArea(a));
  const used = new Set();
  let islet = 0;
  return polygons.map(polygon => {
    const mass = masses.find(
      (m, k) => !used.has(m.id) && massSpine(m, seed + k * 31).some(p => pointInPoly(p, polygon)),
    );
    if (!mass) return { id: `islet-${++islet}`, name: '', roughness: 0.06, polygon };
    used.add(mass.id);
    return { id: mass.id, name: mass.name ?? mass.id, roughness: 0.06, polygon };
  });
}

/** Range spines become crest lines that wander a little, as real crests do. */
function rangesToMountains(ranges, seed) {
  return ranges.map((r, k) => {
    const nx = fbm(seed + 700 + k, { octaves: 2, scale: 6 });
    const ny = fbm(seed + 800 + k, { octaves: 2, scale: 6 });
    const path = resample(r.spine, 1).map(([x, y], i, all) => {
      const pin = i === 0 || i === all.length - 1 ? 0 : 0.6;
      return [round(x + pin * nx(x, y)), round(y + pin * ny(x, y))];
    });
    return {
      name: r.name ?? '',
      path,
      width: r.width ?? 3,
      snow: !!r.snow,
      kind: r.kind ?? 'range',
    };
  });
}

const round = v => Math.round(v * 100) / 100;
