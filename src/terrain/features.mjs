// Typed coastal features of a terrain plan (T3). Most of them become extra masses, so they get the
// same warped, noisy coast as the continents:
//
//   isthmus      a winding land bridge between two points; narrow in the middle, wide where it meets
//                the land, with `bends` lateral swings (so its centre line has bends - 1 inflections)
//   peninsula    a tapering tongue of land from `at` towards `direction`
//   archipelago  islands strung along a path, smaller and more worn towards the old end
//   bay          carved out of the field after the masses: sea bites into the coast
//   lake         a lakes[] ellipse on land
import { rng, resample, dist } from '../core/geometry.mjs';
import { fbm } from './height.mjs';

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const unit = (a, b) => {
  const d = dist(a, b) || 1;
  return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
};

/** Width profile of an isthmus: full at both ends, pinched in the middle, with one bulge. */
export const isthmusWidth = (t, min, max) => {
  const pinch = 1 - Math.sin(Math.PI * t);
  const bulge = 0.3 * Math.max(0, Math.sin(Math.PI * (3 * t - 0.6)));
  return min + (max - min) * Math.min(1, pinch + bulge);
};

function isthmus(f, seed) {
  const min = f.minWidth ?? 0.8,
    max = Math.max(f.maxWidth ?? 4, min * 3);
  const bends = f.bends ?? 3;
  const dir = unit(f.from, f.to),
    normal = [-dir[1], dir[0]];
  const swing = (f.swing ?? 0.12) * dist(f.from, f.to);
  // reach a little into the land at both ends, so the bridge always joins its masses
  const a = [f.from[0] - dir[0] * max * 0.6, f.from[1] - dir[1] * max * 0.6];
  const b = [f.to[0] + dir[0] * max * 0.6, f.to[1] + dir[1] * max * 0.6];
  const n = 32,
    spine = [],
    width = [];
  const phase = rng(seed)() < 0.5 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const off = phase * swing * Math.sin(Math.PI * bends * t);
    const p = lerp(a, b, t);
    spine.push([p[0] + normal[0] * off, p[1] + normal[1] * off]);
    width.push(isthmusWidth(t, min, max));
  }
  return { id: f.id ?? 'isthmus', spine, width, rough: f.rough ?? 0.45, feature: true };
}

function peninsula(f, seed) {
  const length = f.length ?? 6,
    width = f.width ?? 2;
  const angle = ((f.direction ?? 0) * Math.PI) / 180;
  const dir = [Math.cos(angle), Math.sin(angle)];
  const bend = fbm(seed, { octaves: 2, scale: length });
  const base = [f.at[0] - dir[0] * width * 0.5, f.at[1] - dir[1] * width * 0.5];
  const spine = [],
    widths = [];
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const p = [base[0] + dir[0] * length * t, base[1] + dir[1] * length * t];
    const off = bend(p[0], p[1]) * length * 0.25 * t;
    spine.push([p[0] - dir[1] * off, p[1] + dir[0] * off]);
    widths.push(width * (1 - 0.7 * t) + 0.2);
  }
  return { id: f.id ?? 'peninsula', spine, width: widths, rough: f.rough ?? 0.45, feature: true };
}

/** 0 at the young end of an archipelago, 1 at the old end (`north-old`, `east-old`, ...). */
function oldness(p, path, gradient) {
  if (!gradient) return 0.5;
  const [side] = gradient.split('-');
  const xs = path.map(q => q[0]),
    ys = path.map(q => q[1]);
  const span = (lo, hi, v) => (hi - lo < 1e-6 ? 0.5 : (v - lo) / (hi - lo));
  const x = span(Math.min(...xs), Math.max(...xs), p[0]),
    y = span(Math.min(...ys), Math.max(...ys), p[1]);
  return { north: 1 - y, south: y, west: 1 - x, east: x }[side] ?? 0.5;
}

function archipelago(f, seed) {
  const r = rng(seed);
  const count = f.count ?? 8,
    size = f.size ?? 1.2;
  const stations = resample(f.path, Math.max(0.5, pathLength(f.path) / count)).slice(0, count);
  return stations.map((p, i) => {
    const old = oldness(p, f.path, f.ageGradient);
    const scale = 1 - 0.55 * old;
    const angle = r() * Math.PI,
      half = size * (0.45 + r() * 0.4) * scale;
    const jitter = (r() - 0.5) * size * 1.5;
    const c = [p[0] + jitter, p[1] + (r() - 0.5) * size * 1.5];
    return {
      id: `${f.id ?? 'archipelago'}-${i + 1}`,
      spine: [
        [c[0] - half * Math.cos(angle), c[1] - half * Math.sin(angle)],
        [c[0] + half * Math.cos(angle), c[1] + half * Math.sin(angle)],
      ],
      width: size * (1 + r() * 0.5) * scale,
      rough: 0.5 + 0.3 * old,
      feature: true,
      center: c,
      old,
    };
  });
}

const pathLength = p => p.slice(1).reduce((s, q, i) => s + dist(p[i], q), 0);

/** Extra masses drawn from the plan's isthmus, peninsula and archipelago features. */
export function featureMasses(plan, seed) {
  const out = [];
  (plan.features ?? []).forEach((f, k) => {
    const s = seed + 1000 + k * 97;
    if (f.type === 'isthmus') out.push(isthmus(f, s));
    if (f.type === 'peninsula') out.push(peninsula(f, s));
    if (f.type === 'archipelago') out.push(...archipelago(f, s));
  });
  return out;
}

/** Bays: the sea bites into the land within `size` of `at`, with a noisy rim. */
export function carveBays(field, plan, seed) {
  const bays = (plan.features ?? []).filter(f => f.type === 'bay');
  bays.forEach((b, k) => {
    const r = b.size ?? 3;
    const rim = fbm(seed + 2000 + k, { octaves: 4, scale: r, persistence: 0.6 });
    for (let i = 0; i < field.land.length; i++) {
      const p = field.point(i);
      const d = dist(p, b.at);
      if (d > r * 2) continue;
      const edge = (d + 0.35 * r * rim(p[0], p[1]) - r) / r; // < 0 inside the bay
      if (edge < field.land[i]) field.land[i] = edge;
    }
  });
}

/** Lakes of the plan as lakes[] ellipses. */
export function featureLakes(plan, seed) {
  const r = rng(seed + 3000);
  return (plan.features ?? [])
    .filter(f => f.type === 'lake')
    .map(f => {
      const size = f.size ?? 1.5;
      const stretch = 0.6 + r() * 0.3;
      const wide = r() < 0.5;
      // the plan's own shape when it gives one (a long lake runs the way the story says)
      const given = Number.isFinite(f.rx) && Number.isFinite(f.ry);
      return {
        name: f.name ?? '',
        x: f.at[0],
        y: f.at[1],
        rx: round(given ? f.rx : wide ? size : size * stretch),
        ry: round(given ? f.ry : wide ? size * stretch : size),
        salt: !!f.salt,
      };
    });
}

/** Volcanoes on the young islands of archipelagos marked `volcanic`. */
export function featureVolcanoes(plan, seed) {
  const out = [];
  (plan.features ?? []).forEach((f, k) => {
    if (f.type !== 'archipelago' || !f.volcanic) return;
    for (const island of archipelago(f, seed + 1000 + k * 97))
      if (island.old < 0.5) out.push({ x: round(island.center[0]), y: round(island.center[1]) });
  });
  return out;
}

const round = v => Math.round(v * 100) / 100;
