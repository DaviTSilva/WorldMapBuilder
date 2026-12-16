// Biomes of a terrain plan by climate (T5).
//
//   temperature  from latitude (climate.latTop at y = 0, climate.latBottom at the bottom edge), minus
//                6.5 °C per km of altitude
//   wind         trade winds from the east below 30°, westerlies from 30° to 60°, polar easterlies above
//   moisture     picked up over the sea, carried downwind, lost over land and, much faster, when the
//                air climbs a slope: the lee of a range is dry (rain shadow)
//   rain         moisture times the latitude belt: wet near the equator, dry at 20-30° (the deserts of
//                the subtropical highs), wet again at 40-60°, dry near the poles
//   trades       below 35°, fresh trade-wind air still rains on the windward coast: east coasts in
//                the trades are wet (Brazil, Madagascar), interiors and lee sides dry (Sahara, Atacama)
//   inland seas  a sea closed by land (80 % of the rays from it reach a shore within 30 units, and
//                no opening wider than 45°) is an inland sea. In the trades, air that crossed a warm one (water above 18 °C) rains on
//                the shore downwind, as the trades off the Caribbean wet Central America: the
//                wind is taken from the east to the pole-side diagonal (NE trades in the north, SE in
//                the south). Between 30° and 42°, its coasts are mediterranean, like the real one.
//   currents     `current` features with temperature "cold" dry and cool the coast they pass
//                (coastal deserts with fog: Atacama, Namib); "warm" ones wet and warm it (monsoon
//                coasts: Brazil's east coast, Florida)
//   biome        Whittaker-style table of temperature and rain, plus highland and ice on high ground
//                and wetland along the low course of major rivers; `biome` features of the plan force
//                a type in an area: a disc (`at`, `size`), a polygon, or a band along a coast
//                (`coast` path, `width`), for farmland around a capital, salt flats, badlands...
//   names        a region named for what grows there ("Grey Woods", "The Marsh") gets that biome
//                around its name: the story wins over the climate model
//   rivers       gallery forest: wherever it is warm and wet enough for trees, a band of forest follows
//                every river and stream, so in a savanna the forest traces the drainage network
//
// The class grid is cleaned with a majority filter and traced like the coast, so biome edges follow
// rain shadows, coasts and rivers instead of straight lines.
import { components, marchingSquares, chaikin, simplifyRing } from '../core/contour.mjs';
import { polyArea, dist, distToPolyline, pointInPoly } from '../core/geometry.mjs';
import { fbm } from './height.mjs';
import { impliedBiomes } from '../core/biome-names.mjs';

/** Latitude belts of rainfall (Hadley, Ferrel and polar cells), linearly interpolated. */
const RAIN_BELT = [
  [0, 1],
  [10, 0.9],
  [22, 0.28],
  [30, 0.3],
  [45, 0.8],
  [58, 0.7],
  [70, 0.35],
  [90, 0.2],
];
const belt = lat => {
  const a = Math.min(90, Math.abs(lat));
  for (let i = 1; i < RAIN_BELT.length; i++)
    if (a <= RAIN_BELT[i][0]) {
      const [l0, v0] = RAIN_BELT[i - 1],
        [l1, v1] = RAIN_BELT[i];
      return v0 + ((v1 - v0) * (a - l0)) / (l1 - l0);
    }
  return 0.2;
};

/** Wind direction (x component, +1 = blowing towards the east) at a latitude. */
export const windAt = lat => (Math.abs(lat) < 30 || Math.abs(lat) > 60 ? -1 : 1);

/** Altitude in km of a field height: plains stay under ~0.2 km, range crests reach 3-4 km. */
const km = e => (e < 0.35 ? e * 0.6 : 0.21 + (e - 0.35) * 4);

/** Mean annual sea-level temperature (°C) at a latitude: 27 at the equator, ~9 at 50°, -8 at 70°. */
export const tempAt = lat => 27 - 0.0072 * lat * lat;

/**
 * Temperature (°C) and rain (0..1+) on every cell of the field.
 * @returns {{ temp: Float32Array, rain: Float32Array, lat: (y: number) => number }}
 */
export function climateField(field, plan, F, seed = 7) {
  const { w, h, land, elev, ridge, cell } = field;
  const c = plan.climate ?? { latTop: 60, latBottom: 0 };
  const lat = y => c.latTop + ((c.latBottom - c.latTop) * y) / F.H;
  const temp = new Float32Array(w * h),
    rain = new Float32Array(w * h);
  // over land the air dries out (half its moisture in ~20 units), except in the tropics, where the
  // forest gives back what it receives (recycling keeps the Amazon wet thousands of km inland)
  const decayAt = la => Math.exp(-cell / (Math.abs(la) < 18 ? 110 : 30));
  // the belts are not ruler lines: latitude is bent by up to ~4° of slow noise
  const bend = fbm(seed + 6200, { octaves: 3, scale: 14 });
  for (let y = 0; y < h; y++) {
    let m = 1;
    const wind = windAt(lat((y + 0.5) * cell));
    for (let k = 0; k < w; k++) {
      const x = wind > 0 ? k : w - 1 - k;
      const i = y * w + x;
      const la = lat((y + 0.5) * cell) + 4 * bend((x + 0.5) * cell, (y + 0.5) * cell);
      const decay = decayAt(la);
      if (land[i] <= 0) {
        m = Math.min(1, m + 0.08); // the sea recharges the air
        continue;
      }
      const prev = wind > 0 ? i - 1 : i + 1;
      // only ranges lift the air: the small bumps of the land noise would add up and dry everything
      const climb = x > 0 && x < w - 1 && land[prev] > 0 ? Math.max(0, ridge[i] - ridge[prev]) : 0;
      const orographic = Math.min(m, climb * 9); // a windward slope rains out the air that climbs it
      // the subtropical highs dry the air from above, but trade-wind air fresh from the sea still
      // rains on the windward coast before it dries out inland
      const b = Math.abs(la) < 35 && wind < 0 ? belt(la) + 0.45 * m * (1 - belt(la)) : belt(la);
      rain[i] = b * (0.35 + 0.65 * m) + orographic * 2;
      m = Math.max(0, m * decay - orographic);
      temp[i] = tempAt(la) - 6.5 * km(elev[i]);
    }
  }
  oceanCurrents(field, plan, temp, rain);
  const inland = inlandSeas(field, F, lat);
  inlandSeaRain(field, inland, rain, lat);
  // the sweep runs row by row, so a rain shadow would stop dead on the row where its range ends;
  // air spreads, so the rain is blurred over ~2.5 units (two box passes each way)
  const r = Math.max(1, Math.round(2.5 / cell));
  for (let pass = 0; pass < 2; pass++) boxBlur(rain, land, w, h, r);
  return { temp, rain, lat, inland };
}

/** Rays cast from a sea cell to decide whether it is enclosed, and how far they look (units). */
const ENCLOSURE_RAYS = 32,
  ENCLOSURE_REACH = 30,
  /** Share of rays that must reach land for the sea to count as inland... */
  ENCLOSED = 0.8,
  /** ...and its widest opening to the ocean, in neighbouring rays (45°): a gulf is not inland. */
  MAX_OPENING = 4,
  /** Sea surface warm enough to feed rain (°C, from latitude: about 35° and closer to the equator). */
  WARM_SEA = 18;

/**
 * Inland seas on a 1-unit grid: { at(p) -> 0 (land or open sea), 1 (inland sea), 2 (warm inland sea),
 * distance(p) -> units to the nearest inland sea, up to 6 (Infinity beyond) }. A sea cell is inland
 * when at least ENCLOSED of ENCLOSURE_RAYS rays reach land within ENCLOSURE_REACH units and at most
 * MAX_OPENING neighbouring rays find open sea; rays that leave the map find open sea.
 */
export function inlandSeas(field, F, lat) {
  const W = Math.ceil(F.W),
    H = Math.ceil(F.H);
  const landAt = (x, y) => {
    const cx = Math.floor(x / field.cell),
      cy = Math.floor(y / field.cell);
    if (cx < 0 || cy < 0 || cx >= field.w || cy >= field.h) return null; // off the map
    return field.land[cy * field.w + cx] > 0;
  };
  const kind = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const px = x + 0.5,
        py = y + 0.5;
      if (landAt(px, py) !== false) continue;
      const open = [];
      for (let r = 0; r < ENCLOSURE_RAYS; r++) {
        const a = (r / ENCLOSURE_RAYS) * 2 * Math.PI,
          dx = Math.cos(a),
          dy = Math.sin(a);
        let hit = false;
        for (let d = 1; d <= ENCLOSURE_REACH && !hit; d += 1) {
          const at = landAt(px + dx * d, py + dy * d);
          if (at === null) break;
          hit = at;
        }
        open.push(!hit);
      }
      let run = 0,
        widest = 0;
      for (const o of [...open, ...open]) widest = Math.max(widest, (run = o ? run + 1 : 0));
      const closed = open.filter(o => !o).length;
      if (closed >= ENCLOSED * ENCLOSURE_RAYS && widest <= MAX_OPENING)
        kind[y * W + x] = tempAt(lat(py)) >= WARM_SEA ? 2 : 1;
    }
  // distance (in cells, 8-neighbour) to the nearest inland sea cell, up to 6
  const near = new Uint8Array(W * H).fill(255);
  let frontier = [];
  for (let i = 0; i < W * H; i++) if (kind[i]) ((near[i] = 0), frontier.push(i));
  for (let d = 1; d <= 6 && frontier.length; d++) {
    const next = [];
    for (const i of frontier)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = (i % W) + dx,
            y = Math.floor(i / W) + dy;
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const j = y * W + x;
          if (near[j] === 255) ((near[j] = d), next.push(j));
        }
    frontier = next;
  }
  const index = p => {
    const x = Math.floor(p[0]),
      y = Math.floor(p[1]);
    return x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x;
  };
  return {
    at: p => (index(p) < 0 ? 0 : kind[index(p)]),
    distance: p => (index(p) < 0 ? Infinity : near[index(p)] === 255 ? Infinity : near[index(p)]),
  };
}

/**
 * Trade-wind rain off warm inland seas: a land cell in the trades (below 30°) whose upwind side, within
 * 12 units, is a warm inland sea gets up to 0.45 more rain, by the fetch of warm water the air crossed
 * (full at 8 units) and fading with the distance it has since travelled over land (e-folding 6 units).
 */
function inlandSeaRain(field, inland, rain, lat) {
  const { land } = field;
  for (let i = 0; i < land.length; i++) {
    if (land[i] <= 0) continue;
    const p = field.point(i),
      la = lat(p[1]);
    if (Math.abs(la) >= 30) continue;
    const pole = la >= 0 ? -1 : 1; // the trades blow from the east and from the pole side
    let best = 0;
    for (const [ux, uy] of [
      [1, 0],
      [0.89, 0.45 * pole],
      [0.71, 0.71 * pole],
    ]) {
      let overLand = 0,
        fetch = 0;
      for (let d = 0.5; d <= 27; d += 0.5) {
        const q = [p[0] + ux * d, p[1] + uy * d];
        const at = cellIndex(field, q);
        if (at < 0) break;
        const kind = inland.at(q),
          sea = field.land[at] <= 0;
        if (!sea) {
          if (fetch) break; // the far shore of the sea
          overLand = d;
          if (overLand > 12) break;
          continue;
        }
        if (kind !== 2) break; // open ocean or a cold sea: the usual sweep already counts it
        fetch += 0.5;
        if (fetch >= 15) break;
      }
      if (fetch) best = Math.max(best, Math.min(1, fetch / 8) * Math.exp(-overLand / 6));
    }
    rain[i] += 0.45 * best;
  }
}

const cellIndex = (field, [x, y]) => {
  const cx = Math.floor(x / field.cell),
    cy = Math.floor(y / field.cell);
  return cx < 0 || cy < 0 || cx >= field.w || cy >= field.h ? -1 : cy * field.w + cx;
};

/**
 * Coasts within 5 units of a current feature with a `temperature`: a cold one takes up to 65 % of
 * the rain and 3 °C, a warm one adds up to 0.2 rain and 1.5 °C, fading with distance.
 */
function oceanCurrents(field, plan, temp, rain) {
  const currents = (plan.features ?? []).filter(
    f => f.type === 'current' && ['cold', 'warm'].includes(f.temperature) && f.path?.length > 1,
  );
  if (!currents.length) return;
  const D = 5;
  for (let i = 0; i < field.land.length; i++) {
    if (field.land[i] <= 0) continue;
    const p = field.point(i);
    for (const f of currents) {
      const d = distToPolyline(p, f.path);
      if (d >= D) continue;
      const near = 1 - d / D;
      if (f.temperature === 'cold') {
        rain[i] *= 1 - 0.65 * near;
        temp[i] -= 3 * near;
      } else {
        rain[i] += 0.2 * near;
        temp[i] += 1.5 * near;
      }
    }
  }
}

/** Box blur of a land-only field, rows then columns; sea cells neither give nor take. */
function boxBlur(v, land, w, h, r) {
  const tmp = new Float32Array(v.length);
  const line = (n, at) => {
    let sum = 0,
      count = 0;
    const get = k => at(k);
    for (let k = 0; k < Math.min(n, r); k++)
      if (land[get(k)] > 0) [sum, count] = [sum + v[get(k)], count + 1];
    for (let k = 0; k < n; k++) {
      const add = k + r,
        drop = k - r - 1;
      if (add < n && land[get(add)] > 0) [sum, count] = [sum + v[get(add)], count + 1];
      if (drop >= 0 && land[get(drop)] > 0) [sum, count] = [sum - v[get(drop)], count - 1];
      tmp[get(k)] = land[get(k)] > 0 && count ? sum / count : v[get(k)];
    }
  };
  for (let y = 0; y < h; y++) line(w, k => y * w + k);
  v.set(tmp);
  for (let x = 0; x < w; x++) line(h, k => k * w + x);
  v.set(tmp);
}

/** Biome type from temperature (°C), rain (0..1+) and altitude (km). */
export function classify(t, r, altitude) {
  if (altitude > 2.6) return t < -2 ? 'ice' : 'highland';
  if (t < -6) return 'ice';
  if (t < 1) return 'tundra';
  if (t < 7) return r > 0.32 ? 'boreal_forest' : 'tundra';
  if (t < 17) {
    if (r > 0.62) return 'temperate_forest';
    if (r > 0.4) return 'grassland';
    if (r > 0.24) return 'semi_arid';
    return 'desert';
  }
  if (r > 0.72) return 'tropical_forest';
  if (r > 0.46) return 'savanna';
  if (r > 0.26) return 'semi_arid';
  return 'desert';
}

const TYPES = [
  'grassland',
  'farmland',
  'temperate_forest',
  'boreal_forest',
  'tropical_forest',
  'savanna',
  'mediterranean',
  'semi_arid',
  'desert',
  'badlands',
  'wetland',
  'tundra',
  'ice',
  'highland',
  'salt_flat',
];

/**
 * Biomes for the land of a generated world.
 * @param {object} field   height field (after deltas)
 * @param {object} plan    terrain plan
 * @param {object} F       frame
 * @param {{ seed: number, rivers?: object[], climate?: object, named?: object[] }} options
 *   rivers: generated rivers and streams (gallery forest, wetlands); climate: climateField() result;
 *   named: the world's regions, each given the biome its name implies (see namedBiomes)
 * @returns {{ type: string, polygon: number[][] }[]}
 */
export function generateBiomes(
  field,
  plan,
  F,
  { seed, rivers = [], climate, named = [], settled = [] },
) {
  const { w, h, land, elev, cell, point } = field;
  const { temp, rain, lat, inland } = climate ?? climateField(field, plan, F, seed);
  const jitter = fbm(seed + 6000, { octaves: 4, scale: 6 }); // edges are transitions, not lines
  // the snow line and the tree line are ragged too: a straight crest must not give a ruled ice strip
  const snow = fbm(seed + 6300, { octaves: 3, scale: 1.5 });
  const cls = new Uint8Array(w * h).fill(255);
  for (let i = 0; i < w * h; i++) {
    if (land[i] <= 0) continue;
    const p = point(i);
    const j = jitter(p[0], p[1]);
    let type = classify(
      temp[i] + 3.5 * j,
      rain[i] * (1 + 0.3 * j),
      km(elev[i]) + 0.6 * snow(p[0], p[1]),
    );
    // west coasts (6 units deep) and the shores of inland seas (2.5 units) at 30-42°: dry summers,
    // mild winters; an inland sea's winter storms reach 2 units into a coast that would be desert.
    // The interior behind such a shore keeps its steppe or desert
    const la = Math.abs(lat(p[1]));
    if (la > 30 && la < 42) {
      const toInland = inland?.distance(p) ?? Infinity;
      if (
        (['grassland', 'semi_arid', 'savanna'].includes(type) &&
          (coastalWest(field, i) || toInland <= 2.5)) ||
        (type === 'desert' && toInland <= 2)
      )
        type = 'mediterranean';
    }
    cls[i] = TYPES.indexOf(type);
  }
  markWetlands(field, cls, rivers);
  for (const f of (plan.features ?? []).filter(
    f => f.type === 'biome' && TYPES.includes(f.biome),
  )) {
    const inside = biomeArea(f, seed);
    for (let i = 0; i < w * h; i++) {
      if (land[i] <= 0) continue;
      if (inside(point(i))) cls[i] = TYPES.indexOf(f.biome);
    }
  }
  // towns clear their fields, even in a forest the plan forces (a clearing), unless set in the forest
  clearForest(field, cls, settled, seed);
  for (const f of namedBiomes(named, { w, h, cell }, cls, temp)) {
    const inside = biomeArea(f, seed);
    for (let i = 0; i < w * h; i++) if (land[i] > 0 && inside(point(i))) cls[i] = f.type;
  }

  const thin = Math.max(1, Math.round(0.8 / cell)); // strips under ~0.8 units across read as lines
  const clean = majority(majority(majority(dethin(cls, w, h, thin), w, h), w, h), w, h);
  // after the cleanup, which would erase strips this narrow
  galleryForest(field, clean, temp, rain, rivers, seed);
  const out = [];
  for (let t = 0; t < TYPES.length; t++) {
    const mask = new Uint8Array(w * h);
    let any = false;
    for (let i = 0; i < w * h; i++) if (clean[i] === t) any = mask[i] = 1;
    if (!any) continue;
    const { labels, sizes } = components(mask, w, h, 1);
    const minCells = 1.2 / cell ** 2; // patches under ~1 unit² are noise at map scale
    for (let i = 0; i < w * h; i++) if (mask[i] && sizes[labels[i]] < minCells) mask[i] = 0;
    for (const ring of marchingSquares(mask, w, h, cell)) {
      const poly = simplifyRing(chaikin(chaikin(ring)), 0.08).map(([x, y]) => [
        Math.round(x * 100) / 100,
        Math.round(y * 100) / 100,
      ]);
      if (poly.length >= 3 && polyArea(poly) >= 1) out.push({ type: TYPES[t], polygon: poly });
    }
  }
  // big patches first, so small ones (an oasis, a city's farmland) are painted on top of them
  return out.sort((a, b) => polyArea(b.polygon) - polyArea(a.polygon));
}

/**
 * The story names the land; the climate model does not read the story. A region whose name says what
 * grows there ("Grey Woods", "The Marsh", "Red Sands") gets that biome around its name, when the
 * climate gave something else under at least two of three points along it (the composition QA's
 * test). Forests take the kind the temperature grows (the gallery-forest thresholds); the disc is
 * about as wide as the name.
 * @returns {{ type: number, at: number[], size: number }[]} class index, centre and radius
 */
export function namedBiomes(regions, grid, cls, temp) {
  const { w, h, cell } = grid;
  const index = ([x, y]) => {
    const gx = Math.floor(x / cell),
      gy = Math.floor(y / cell);
    return gx < 0 || gy < 0 || gx >= w || gy >= h ? -1 : gy * w + gx;
  };
  const out = [];
  for (const r of regions) {
    const wanted = r.name && impliedBiomes(r.name);
    if (!wanted || !Number.isFinite(r.x) || !Number.isFinite(r.y)) continue;
    const size = Math.min(6, Math.max(3.5, String(r.name).length * 0.45));
    const samples = [-0.7, 0, 0.7].map(f => index([r.x + f * size, r.y]));
    const agree = samples.filter(i => i >= 0 && wanted.includes(TYPES[cls[i]])).length;
    if (agree >= 2) continue;
    const at = index([r.x, r.y]);
    let type = wanted[0];
    if (type.endsWith('_forest') && at >= 0)
      type =
        temp[at] >= 18 ? 'tropical_forest' : temp[at] >= 4 ? 'temperate_forest' : 'boreal_forest';
    if (!wanted.includes(type)) type = wanted[0];
    out.push({ type: TYPES.indexOf(type), at: [r.x, r.y], size });
  }
  return out;
}

/** Forest a settlement would have cleared: towns sit in fields, not under an unbroken canopy. */
const FORESTS = ['temperate_forest', 'boreal_forest', 'tropical_forest'];
const CLEARING = 2.2; // radius (units) of the fields round a town; a capital's are larger

/**
 * Settled land is farmed: around every city the forest the climate would grow becomes farmland,
 * with a ragged edge, unless the story sets the town in a forest, a marsh, on a mountain or a lake.
 * A region named after a forest still wins (it comes after).
 */
export function clearForest(field, cls, cities, seed) {
  const { w, h, land, point, cell } = field;
  const forests = new Set(FORESTS.map(t => TYPES.indexOf(t)));
  const farm = TYPES.indexOf('farmland');
  const edge = fbm(seed + 6400, { octaves: 3, scale: 2, persistence: 0.6 });
  for (const c of cities) {
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
    if (['forest', 'marsh', 'mountain', 'lake'].includes(c.setting)) continue; // the story keeps it there
    const r = CLEARING * (c.capital ? 1.4 : 1);
    const reach = Math.ceil((r * 1.4) / cell);
    const cx = Math.floor(c.x / cell),
      cy = Math.floor(c.y / cell);
    for (let gy = Math.max(0, cy - reach); gy <= Math.min(h - 1, cy + reach); gy++)
      for (let gx = Math.max(0, cx - reach); gx <= Math.min(w - 1, cx + reach); gx++) {
        const i = gy * w + gx;
        if (land[i] <= 0 || !forests.has(cls[i])) continue;
        const p = point(i);
        if (Math.hypot(p[0] - c.x, p[1] - c.y) + 0.4 * r * edge(p[0], p[1]) < r) cls[i] = farm;
      }
  }
}

/**
 * The area of a `biome` feature, with ragged edges: a band `width` units (3) each side of a `coast`
 * path (a coastal strip: the sea side is not land anyway), a `polygon`, or a disc of radius `size`
 * (3) around `at`.
 */
export function biomeArea(f, seed) {
  if (f.coast?.length >= 2) {
    const width = f.width ?? 3;
    const edge = fbm(seed + 6110, { octaves: 3, scale: Math.max(1.5, width), persistence: 0.6 });
    return p => distToPolyline(p, f.coast) + 0.35 * width * edge(p[0], p[1]) < width;
  }
  if (f.polygon?.length >= 3) {
    const warp = fbm(seed + 6120, { octaves: 3, scale: 2.5, persistence: 0.6 });
    return p =>
      pointInPoly([p[0] + 0.8 * warp(p[0], p[1]), p[1] + 0.8 * warp(p[1], p[0])], f.polygon);
  }
  const r = f.size ?? 3;
  const edge = fbm(seed + 6100, { octaves: 3, scale: r, persistence: 0.6 });
  return p => dist(p, f.at) + 0.4 * r * edge(p[0], p[1]) < r;
}

/**
 * Merges strips at most `max` cells across (a ruled snow line along a straight crest) into the
 * class on their left (or top), row by row and then column by column. Strips against the sea stay.
 */
function dethin(cls, w, h, max) {
  const out = Uint8Array.from(cls);
  const pass = (n, lines, at) => {
    for (let l = 0; l < lines; l++)
      for (let k = 1; k < n;) {
        const c = out[at(l, k)];
        let e = k;
        while (e < n && out[at(l, e)] === c) e++;
        const before = out[at(l, k - 1)];
        if (
          c !== 255 &&
          e < n &&
          e - k <= max &&
          before !== 255 &&
          out[at(l, e)] !== 255 &&
          before !== c
        )
          for (let j = k; j < e; j++) out[at(l, j)] = before;
        k = e;
      }
  };
  pass(w, h, (y, x) => y * w + x);
  pass(h, w, (x, y) => y * w + x);
  return out;
}

/**
 * Gallery forest: open land (grassland, savanna, semi-arid, mediterranean) along a river turns to
 * forest where it is warm and wet enough for trees: tropical above 18 °C and rain 0.36, temperate
 * above 4 °C and rain 0.28. Bands are ~1.5 units each side of a major river, 1 of a named river and
 * 0.55 of a stream, with ragged edges. Deserts keep their rivers bare, as the Nile's banks are.
 */
function galleryForest(field, cls, temp, rain, rivers, seed) {
  const { w, h, cell, land } = field;
  const open = new Set(
    ['grassland', 'savanna', 'semi_arid', 'mediterranean'].map(t => TYPES.indexOf(t)),
  );
  const tropical = TYPES.indexOf('tropical_forest'),
    temperate = TYPES.indexOf('temperate_forest');
  const edge = fbm(seed + 6400, { octaves: 2, scale: 2 });
  for (const r of rivers.filter(r => r.path?.length > 1)) {
    const R = r.major ? 1.5 : r.stream ? 0.55 : 1;
    const reach = Math.ceil((R * 1.4) / cell);
    for (let s = 0; s < r.path.length - 1; s++) {
      const [a, b] = [r.path[s], r.path[s + 1]];
      const steps = Math.ceil(dist(a, b) / cell) + 1;
      for (let t = 0; t <= steps; t++) {
        const p = [a[0] + ((b[0] - a[0]) * t) / steps, a[1] + ((b[1] - a[1]) * t) / steps];
        const cx = Math.floor(p[0] / cell),
          cy = Math.floor(p[1] / cell);
        for (let dy = -reach; dy <= reach; dy++)
          for (let dx = -reach; dx <= reach; dx++) {
            const x = cx + dx,
              y = cy + dy;
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            const i = y * w + x;
            if (land[i] <= 0 || !open.has(cls[i])) continue;
            const q = field.point(i);
            if (dist(q, p) > R * (1 + 0.35 * edge(q[0], q[1]))) continue;
            if (temp[i] >= 18 && rain[i] >= 0.36) cls[i] = tropical;
            else if (temp[i] >= 4 && temp[i] < 18 && rain[i] >= 0.28) cls[i] = temperate;
          }
      }
    }
  }
}

/** Within 6 units of a coast that faces west (sea to the west of the cell). */
function coastalWest(field, i) {
  const { w, land, cell } = field;
  const steps = Math.round(6 / cell);
  for (let k = 1; k <= steps; k++) {
    const x = (i % w) - k;
    if (x < 0) return false;
    if (land[i - k] <= 0) return true;
  }
  return false;
}

/** Wetland along the lower third of major rivers where the land is low and wet. */
function markWetlands(field, cls, rivers) {
  const { w, h, elev, cell } = field;
  const wet = [
    TYPES.indexOf('tropical_forest'),
    TYPES.indexOf('temperate_forest'),
    TYPES.indexOf('grassland'),
    TYPES.indexOf('savanna'),
  ];
  for (const r of rivers.filter(r => r.major && r.path?.length > 4)) {
    for (const p of r.path.slice(Math.floor(r.path.length * 0.66))) {
      const cx = Math.floor(p[0] / cell),
        cy = Math.floor(p[1] / cell);
      const R = Math.round(1.4 / cell);
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const x = cx + dx,
            y = cy + dy;
          if (x < 0 || y < 0 || x >= w || y >= h || dx * dx + dy * dy > R * R) continue;
          const i = y * w + x;
          if (wet.includes(cls[i]) && elev[i] < 0.2) cls[i] = TYPES.indexOf('wetland');
        }
    }
  }
}

/** Majority filter over 8 neighbours for a class grid (255 = sea, left alone). */
function majority(cls, w, h) {
  const out = new Uint8Array(cls);
  const count = new Map();
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (cls[i] === 255) continue;
      count.clear();
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const c = cls[i + dy * w + dx];
          if (c !== 255) count.set(c, (count.get(c) ?? 0) + 1);
        }
      let best = cls[i],
        n = 0;
      for (const [c, k] of count) if (k > n) [best, n] = [c, k];
      if (n >= 5) out[i] = best;
    }
  return out;
}
