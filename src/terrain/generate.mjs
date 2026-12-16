// Terrain plan -> world.json geometry. Deterministic for a given plan and seed.
//
// Owns land[], mountains[] (T2; valley walls too), lone peaks in hills[], lakes[] (T3; volcanoes[] too when an archipelago is volcanic) and
// rivers[] when the plan lists rivers (T4), biomes[] when it has a climate (T5) and seaFeatures[]
// (reefs, shoals, currents, trenches; T6)
// (docs/design/terrain-first.md). Nations, cities, routes and labels are left untouched: territories
// may extend past the coast, and autofix moves a city that ends up in the sea onto the nearest land.
import { frameOf, normalize, seedOf } from '../core/schema.mjs';
import { pointInPoly, polyArea, resample } from '../core/geometry.mjs';
import { coastFromMask } from '../analysis/base-image.mjs';
import { heightField, fbm, massSpine } from './height.mjs';
import { featureMasses, carveBays, featureLakes, featureVolcanoes } from './features.mjs';
import { routeRivers, finishRivers, insideAny } from './rivers.mjs';
import { generateBiomes, climateField } from './climate.mjs';
import { drainageNetwork } from './drainage.mjs';
import { generateSea } from './sea.mjs';

/** Features that shape the coast: they cannot apply to a kept coast. */
const LANDFORMS = ['isthmus', 'bay', 'peninsula', 'archipelago'];
/** A legacy island disc as a polygon. */
const disc = i =>
  Array.from({ length: 16 }, (_, k) => [
    i.x + (i.r ?? 0.5) * Math.cos((k / 16) * 2 * Math.PI),
    i.y + (i.r ?? 0.5) * Math.sin((k / 16) * 2 * Math.PI),
  ]);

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
  const plan = w.terrain;
  // coast: "keep" draws everything on the world's own coast (approved, imported or hand-drawn)
  const keep = plan.coast === 'keep';
  const ignored = (plan.features ?? []).filter(f => keep && LANDFORMS.includes(f.type));
  const field = heightField(plan, F, {
    res,
    seed,
    ...(keep
      ? { base: [...w.land.map(l => l.polygon), ...w.islands.map(disc)] }
      : { extra: featureMasses(plan, seed), carve: f => carveBays(f, plan, seed) }),
  });

  // rivers are routed before the coast is traced: a delta grows a lobe of land at its mouth
  const { routed, warnings } = routeRivers(field, plan, { lobes: !keep });
  for (const f of ignored)
    warnings.push(
      `${f.type} "${f.name ?? f.id ?? ''}": ignored, the coast is kept as it is (coast: "keep").`,
    );

  if (!keep) {
    const mask = new Uint8Array(field.w * field.h);
    for (let i = 0; i < mask.length; i++) mask[i] = field.land[i] > 0 ? 1 : 0;
    const { polygons } = coastFromMask(mask, field.w, field.h, F, { ...COAST, field: field.land });
    w.land = nameLand(polygons, w.terrain.masses, seed);
    w.islands = [];
  }
  w.mountains = rangesToMountains(field.ranges, seed); // the curved spines the relief was built on
  // a valley's walls are drawn as worn high ground on both sides of its floor
  w.mountains.push(...valleyWalls(plan));
  // a lone peak is one great mountain glyph with its name: a named hill marked as a peak
  const peaks = (plan.features ?? []).filter(f => f.type === 'peak' && f.at);
  if (peaks.length) {
    const names = new Set(peaks.map(p => p.name).filter(Boolean));
    w.hills = [
      ...w.hills.filter(h => !h.peak && !(h.name && names.has(h.name))),
      ...peaks.map(p => ({
        name: p.name ?? '',
        x: p.at[0],
        y: p.at[1],
        rx: p.size ?? 2.5,
        ry: p.size ?? 2.5,
        peak: true,
        height: p.height ?? 1,
        ...(p.snow ? { snow: true } : {}),
      })),
    ];
  }
  if (!keep || (plan.features ?? []).some(f => f.type === 'lake'))
    w.lakes = featureLakes(plan, seed);
  if (plan.rivers?.length) {
    const polys = w.land.map(l => l.polygon);
    w.rivers = finishRivers(field, routed, { seed, onLand: p => insideAny(polys, p) });
  }
  const climate = plan.climate ? climateField(field, plan, F, seed) : null;
  // the unnamed streams of every basin, denser where it rains more (plan.drainage: false to skip)
  if (plan.rivers?.length && plan.drainage !== false) {
    const polys = w.land.map(l => l.polygon);
    w.rivers.push(
      ...drainageNetwork(field, w.rivers, {
        rain: climate?.rain,
        lakes: w.lakes,
        seed,
        onLand: p => insideAny(polys, p),
        ...(typeof plan.drainage === 'object' ? plan.drainage : {}),
      }),
    );
  }
  if (plan.climate)
    w.biomes = generateBiomes(field, plan, F, {
      seed,
      rivers: w.rivers,
      climate,
      named: w.regions,
      settled: w.cities,
    });
  const sea = generateSea(field, plan, w.land, seed);
  w.seaFeatures = sea.seaFeatures;
  warnings.push(...sea.warnings);
  if ((plan.features ?? []).some(f => f.type === 'archipelago' && f.volcanic))
    w.volcanoes = featureVolcanoes(plan, seed);
  return { world: w, field, warnings };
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

/** The two walls of every valley feature, as worn ranges a little outside its floor. */
function valleyWalls(plan) {
  const out = [];
  for (const f of plan.features ?? []) {
    if (f.type !== 'valley' || !Array.isArray(f.path) || f.path.length < 2) continue;
    const half = (f.width ?? 4) / 2;
    const pts = resample(f.path, 1);
    for (const side of [1, -1]) {
      const path = pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)],
          b = pts[Math.min(pts.length - 1, i + 1)];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const off = side * half * 1.1;
        return [
          round(p[0] - ((b[1] - a[1]) / len) * off),
          round(p[1] + ((b[0] - a[0]) / len) * off),
        ];
      });
      out.push({ name: '', path, width: Math.max(1, half * 0.6), snow: false, kind: 'old' });
    }
  }
  return out;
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
      ...(r.face ? { face: r.face } : {}),
      ...(r.rock ? { rock: r.rock } : {}),
      ...(r.mist ? { mist: true } : {}),
    };
  });
}

const round = v => Math.round(v * 100) / 100;
