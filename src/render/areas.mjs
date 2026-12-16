// How large is the area a region name stands for?
//
// A region in world.json is a name and a point. Its name should be set as large as the area it
// covers, like on a printed map: a wide plain in big spaced capitals, a small dale in a small italic
// name next to its neighbours. The area is the region's own ellipse when the world gives one
// (`rx`, `ry`); otherwise the terrain plan's feature of the same name (a valley, a
// peak), the stretch of the biome the name names ("... Forest"), and last the land closer to its point
// than to any other region's point. Crowded regions get small cells (and small names).
import { pointInPoly, distToPolyline } from '../core/geometry.mjs';

/** Grid step (map units) of the area estimate. */
const STEP = 1;

/** Shape of a set of cells: area, centroid, main axis angle (degrees) and semi-axes (units). */
export function cellShape(cells, step = STEP) {
  const n = cells.length;
  if (!n) return { area: 0, cx: 0, cy: 0, angle: 0, major: 0, minor: 0, cells };
  let cx = 0,
    cy = 0;
  for (const [x, y] of cells) {
    cx += x;
    cy += y;
  }
  cx /= n;
  cy /= n;
  let sxx = 0,
    syy = 0,
    sxy = 0;
  for (const [x, y] of cells) {
    sxx += (x - cx) ** 2;
    syy += (y - cy) ** 2;
    sxy += (x - cx) * (y - cy);
  }
  sxx = sxx / n + step ** 2 / 12;
  syy = syy / n + step ** 2 / 12;
  sxy /= n;
  const mean = (sxx + syy) / 2,
    spread = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy ** 2);
  // the variance of a uniform ellipse along an axis is a²/4
  const major = 2 * Math.sqrt(mean + spread),
    minor = 2 * Math.sqrt(Math.max(0, mean - spread));
  const angle = (Math.atan2(2 * sxy, sxx - syy) / 2) * (180 / Math.PI);
  return { area: n * step * step, cx, cy, angle, major, minor, cells };
}

/** True when `p` lies inside a region's ellipse: rx across, ry up and down (the label's rotation plays no part). */
const inEllipse = (r, [x, y]) => ((x - r.x) / r.rx) ** 2 + ((y - r.y) / r.ry) ** 2 <= 1;

/** Names compared: case, accents and surrounding spaces do not count. */
const key = name =>
  String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/**
 * The cells of the terrain plan's feature of the same name, when the plan has one: a valley's floor
 * and walls, a peak's foot, a lake, a biome polygon. Null when no feature carries the name.
 */
function featureCells(region, features, grid) {
  const f = features.find(x => x.name && key(x.name) === key(region.name));
  if (!f) return null;
  let test = null;
  if (f.type === 'valley' && f.path?.length >= 2) {
    const reach = (f.width ?? 4) * 1.1;
    test = p => distToPolyline(p, f.path) <= reach;
  } else if (f.type === 'peak' && Array.isArray(f.at)) {
    const r = (f.size ?? 2) * 1.6;
    test = p => Math.hypot(p[0] - f.at[0], p[1] - f.at[1]) <= r;
  } else if (f.type === 'lake' && Array.isArray(f.at)) {
    const rx = f.rx ?? f.size ?? 1,
      ry = f.ry ?? f.size ?? 1;
    test = p => ((p[0] - f.at[0]) / rx) ** 2 + ((p[1] - f.at[1]) / ry) ** 2 <= 1;
  } else if (f.polygon?.length >= 3) test = p => pointInPoly(p, f.polygon);
  if (!test) return null;
  const cells = grid.filter(test);
  return cells.length ? cells : null;
}

/**
 * The stretch of the biome a region's name names ("... Forest", "... Marshes") that holds its point
 * or comes within two units of it: the connected cells of that biome, up to `reach` units off. Null when the name names no
 * biome or none lies near.
 */
function biomeCells(region, grid, byCell, wanted, reach) {
  if (!wanted) return null;
  const at = [region.x, region.y];
  const ok = c => wanted.includes(byCell.get(c)) && Math.hypot(c[0] - at[0], c[1] - at[1]) <= reach;
  let seed = null,
    seedD = 2.01;
  for (const c of grid) {
    const d = Math.hypot(c[0] - at[0], c[1] - at[1]);
    if (d < seedD && ok(c)) [seed, seedD] = [c, d];
  }
  if (!seed) return null;
  // the one biome found there: a "Desolation" of badlands does not run on into the tundra beyond
  const kind = byCell.get(seed);
  const index = new Map(grid.map(c => [`${c[0]},${c[1]}`, c]));
  const seen = new Set([seed]),
    queue = [seed];
  while (queue.length) {
    const [x, y] = queue.pop();
    for (const [dx, dy] of [
      [STEP, 0],
      [-STEP, 0],
      [0, STEP],
      [0, -STEP],
    ]) {
      const n = index.get(`${x + dx},${y + dy}`);
      if (n && !seen.has(n) && ok(n) && byCell.get(n) === kind) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return [...seen];
}

/**
 * The area each region's name stands for, in the order of `regions`. `inLand(p)` tells land from
 * water; `width`, `height` the frame. In order of trust:
 *   1. the region's own ellipse (rx, ry), when the world gives one;
 *   2. the terrain plan's feature of the same name (`features`: a valley, a peak, a lake, a biome);
 *   3. the stretch of the biome its name names (`biomeOf(p)`, `impliedBiomes(name)`): "... Forest";
 *   4. otherwise the land left, shared by nearest point among the remaining regions, up to `reach`
 *      units from their point (a quarter of the map's long side by default).
 * @returns {{ area, cx, cy, angle, major, minor, cells, has(p), source }[]}
 */
export function regionAreas(
  regions,
  inLand,
  width,
  height,
  { reach, features = [], biomeOf, impliedBiomes } = {},
) {
  reach ??= Math.max(width, height) / 4;
  const grid = [];
  for (let y = STEP / 2; y < height; y += STEP)
    for (let x = STEP / 2; x < width; x += STEP) if (inLand([x, y])) grid.push([x, y]);
  const byCell = biomeOf ? new Map(grid.map(c => [c, biomeOf(c)])) : new Map();
  const known = regions.map(r => {
    if (r.rx > 0 && r.ry > 0) return { cells: grid.filter(p => inEllipse(r, p)), source: 'given' };
    const fromPlan = featureCells(r, features, grid);
    if (fromPlan) return { cells: fromPlan, source: 'plan' };
    const fromBiome = biomeOf && biomeCells(r, grid, byCell, impliedBiomes?.(r.name), reach);
    if (fromBiome) return { cells: fromBiome, source: 'biome' };
    return null;
  });
  // two names on one stretch of forest (two woods of one wood) split it: each cell to the nearer point
  const owner = new Map();
  known.forEach((k, i) => {
    if (k?.source !== 'biome') return;
    for (const c of k.cells) {
      const j = owner.get(c);
      const d = r => Math.hypot(c[0] - r.x, c[1] - r.y);
      if (j === undefined || d(regions[i]) < d(regions[j])) owner.set(c, i);
    }
  });
  known.forEach((k, i) => {
    if (k?.source === 'biome') k.cells = k.cells.filter(c => owner.get(c) === i);
  });
  // the rest share the land the others do not already name
  const taken = new Set(known.flatMap(k => k?.cells ?? []));
  const shared = regions.map(() => []);
  for (const p of grid) {
    if (taken.has(p)) continue;
    let best = -1,
      bestD = reach;
    regions.forEach((r, i) => {
      if (known[i]) return;
      const d = Math.hypot(p[0] - r.x, p[1] - r.y);
      if (d < bestD) [best, bestD] = [i, d];
    });
    if (best >= 0) shared[best].push(p);
  }
  return regions.map((_, i) => {
    const shape = withMembership(cellShape(known[i]?.cells ?? shared[i]));
    shape.source = known[i]?.source ?? 'shared';
    return shape;
  });
}

/** The area of a polygon (an island), on the same grid. */
export function polygonArea(polygon, width, height) {
  const cells = [];
  for (let y = STEP / 2; y < height; y += STEP)
    for (let x = STEP / 2; x < width; x += STEP)
      if (pointInPoly([x, y], polygon)) cells.push([x, y]);
  return withMembership(cellShape(cells));
}

/** Adds `has(p)`: is `p` in (or within a cell of) the area. */
function withMembership(shape) {
  const keys = new Set(shape.cells.map(([x, y]) => `${Math.floor(x)},${Math.floor(y)}`));
  shape.has = ([x, y]) => keys.has(`${Math.floor(x)},${Math.floor(y)}`);
  return shape;
}

/**
 * How a region name is set for an area of this shape. The span (square root of the area) ranks it:
 *   large   wide spaced capitals, up to 1.9 units tall, on a gentle arc when the area lies level
 *   medium  spaced capitals, about city size
 *   small   a plain italic name, a little smaller than a town's
 * An area only guessed from the land between other regions' points (source 'shared') is at most
 * medium, and small unless its span is 12 units or more.
 * Letter-spacing spreads a capitals name over about two thirds of the area's long axis, within
 * limits, so a large area reads as one name across it.
 * @returns {{ tier: string, size: number, ls: number, caps: boolean, arc: boolean }}
 */
export function regionType(shape, name, { maxSize = 1.9 } = {}) {
  const span = Math.sqrt(shape.area || 0);
  const n = [...String(name)].length || 1;
  // land merely left over between other names is a guess: never set as a large area
  const guessed = shape.source === 'shared';
  if (span < (guessed ? 12 : 9))
    return { tier: 'small', size: 0.82, ls: 0.04, caps: false, arc: false };
  const large = !guessed && span >= 16;
  const size = large
    ? Math.min(maxSize, Math.max(1.25, 0.5 + 0.05 * span))
    : Math.min(1.2, Math.max(0.95, 0.5 + 0.05 * span));
  const target = Math.max(shape.major || 0, 2 * Math.sqrt(shape.area / Math.PI)) * 0.66;
  const spread = target / (n * size) - CAPS_WIDTH;
  const ls = Math.min(large ? 0.9 : 0.45, Math.max(0.1, spread));
  return { tier: large ? 'large' : 'medium', size, ls, caps: true, arc: large };
}

/** Width of a capital letter, as a fraction of the font size (serif, semibold). */
export const CAPS_WIDTH = 0.7;
