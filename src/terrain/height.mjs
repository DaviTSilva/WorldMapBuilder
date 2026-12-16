// Heightmap of a terrain plan. Land is where the height is above 0; the coast is that level curve.
//
// Each mass is a distance field around its spine: 1 on the spine, 0 at half its width, negative
// beyond. The sample point is domain-warped first (the spine bends), then fractal noise is added to
// the field (bays, capes, offshore islets). Because the coast is a level curve of a noisy field, it has
// detail at every scale and no straight or axis-aligned runs, which hand-written outlines always had.
// Ranges add ridged height along their spine (they never move the coast: a boost there would make
// the coast parallel to the crest, a straight line); features (T3) carve into the field before the coast is
// traced. A range is drawn along a curved version of its spine (`curveSpine`) unless it says
// `straight: true`: real ranges bow and wander (the Andes, the Alps, every island arc).
import { valueNoise, rng, resample } from '../core/geometry.mjs';
import { rasterize, chamfer } from '../core/contour.mjs';

/**
 * Fractal noise in about [-1, 1]: `octaves` layers of value noise, each half the size of the last and
 * `persistence` times as strong. Real coasts keep detail at every scale, so the coast uses a high one.
 */
export function fbm(seed, { octaves = 4, scale = 12, persistence = 0.5 } = {}) {
  // value noise sits on a square lattice, so its features line up with x and y; rotating every
  // octave by a different angle removes that bias (it showed as coasts running east-west)
  const layers = Array.from({ length: octaves }, (_, k) => {
    const a = 0.61 + k * 1.13;
    return { n: valueNoise(seed + k * 1013), c: Math.cos(a), s: Math.sin(a) };
  });
  return (x, y) => {
    let sum = 0,
      amp = 1,
      norm = 0,
      f = 1 / scale;
    for (const { n, c, s } of layers) {
      sum += amp * n((x * c - y * s) * f, (x * s + y * c) * f);
      norm += amp;
      amp *= persistence;
      f *= 2;
    }
    return sum / norm;
  };
}

/**
 * Distance from p to a polyline, with the position along it: { d, seg, u } where `seg` is the
 * segment index and `u` (0..1) the position on that segment.
 */
export function nearestOnPath(p, path) {
  let best = { d: Infinity, seg: 0, u: 0 };
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = path[i],
      [bx, by] = path[i + 1];
    const dx = bx - ax,
      dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-9;
    const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / len2));
    const d = Math.hypot(p[0] - ax - u * dx, p[1] - ay - u * dy);
    if (d < best.d) best = { d, seg: i, u };
  }
  return best;
}

/** A one-point mass becomes a short spine in a seeded direction, so it is never a disc. */
export function massSpine(mass, seed) {
  const spine = mass.spine.length === 1 ? [mass.spine[0], mass.spine[0]] : mass.spine;
  if (spine.length > 2 || spine[0][0] !== spine[1][0] || spine[0][1] !== spine[1][1]) return spine;
  const r = rng(seed);
  const angle = r() * Math.PI;
  const half = [mass.width].flat()[0] * 0.35;
  const [x, y] = spine[0];
  return [
    [x - half * Math.cos(angle), y - half * Math.sin(angle)],
    [x + half * Math.cos(angle), y + half * Math.sin(angle)],
  ];
}

const widthAt = (mass, spine, seg, u) => {
  const w = [mass.width].flat();
  if (w.length < spine.length) return w[0];
  return w[seg] + (w[seg + 1] - w[seg]) * u;
};

/**
 * @param {object} plan  world.terrain
 * @param {{ W: number, H: number }} F  frame
 * @param {{ res?: number, seed?: number, extra?: object[], carve?: (field: object) => void }} [options]
 *   res = cells per map unit; extra = more masses (features); carve = edits the land field before
 *   the ranges are added (bays)
 * @returns {{ w: number, h: number, cell: number, land: Float32Array, elev: Float32Array,
 *   point: (i: number) => [number, number] }}
 *   `land` is the field whose 0 level is the coast; `elev` is the height on land (0..1+).
 */
export function heightField(plan, F, { res = 4, seed = 7, extra = [], carve, base } = {}) {
  const w = Math.round(F.W * res),
    h = Math.round(F.H * res),
    cell = F.W / w;
  const land = new Float32Array(w * h).fill(-1);
  const elev = new Float32Array(w * h);
  const ridge = new Float32Array(w * h); // the ranges' share of elev (climate: rain shadows)
  const point = i => [((i % w) + 0.5) * cell, (Math.floor(i / w) + 0.5) * cell];

  if (base) {
    // coast: "keep": the land is the world's own coast (an approved or imported one); the ground
    // rises inland with the distance to the sea, roughened by noise, so rivers still run to the coast
    const inside = rasterize(base, w, h, cell);
    const toSea = chamfer(
      inside.map(v => 1 - v),
      w,
      h,
      cell,
    );
    const toLand = chamfer(inside, w, h, cell);
    const noise = fbm(seed + 300, { octaves: 6, scale: 10, persistence: 0.6 });
    for (let i = 0; i < w * h; i++) {
      const [x, y] = point(i);
      land[i] = inside[i] ? Math.min(1, toSea[i] / 6) : -Math.min(1, toLand[i] / 6);
      if (inside[i])
        elev[i] = Math.max(0.01, 0.35 * Math.min(1, toSea[i] / 14) * (1 + 0.5 * noise(x, y)));
    }
  }
  const masses = (base ? [] : [...(plan.masses ?? []), ...extra]).map((m, k) => {
    const rough = m.rough ?? 0.5;
    return {
      m,
      spine: massSpine(m, seed + k * 31),
      rough,
      warpX: fbm(seed + 100 + k, { octaves: 3, scale: 18 }),
      warpY: fbm(seed + 200 + k, { octaves: 3, scale: 18 }),
      noise: fbm(seed + 300 + k, { octaves: 7, scale: 14, persistence: 0.62 }),
      detail: fbm(seed + 400 + k, { octaves: 4, scale: 3, persistence: 0.6 }),
    };
  });
  for (let i = 0; i < w * h && !base; i++) {
    const [x, y] = point(i);
    let best = -1;
    for (const { m, spine, rough, warpX, warpY, noise, detail } of masses) {
      const warp = 3 + 6 * rough;
      const q = [x + warp * warpX(x, y), y + warp * warpY(x, y)];
      const near = nearestOnPath(q, spine);
      const half = widthAt(m, spine, near.seg, near.u) / 2;
      if (near.d > half * 2.2) continue; // far outside: noise cannot reach the coast from here
      // detail is in map units (coves and headlands of 1-3 units whatever the size of the mass)
      // ...but never more than a share of a narrow mass, or it would cut an isthmus in two
      const d = near.d + (1.8 + 3 * rough) * Math.min(1, half / 2.5) * detail(x, y);
      const v = 1 - d / half + (0.25 + 0.45 * rough) * noise(x, y);
      if (v > best) best = v;
    }
    land[i] = best;
    elev[i] = Math.max(0, best) * 0.35;
  }

  carve?.({ w, h, cell, land, point });

  // ranges: curved over the land just made, then ridged height along the spine, highest at the crest
  const at = ([x, y]) =>
    Math.min(h - 1, Math.max(0, Math.floor(y / cell))) * w +
    Math.min(w - 1, Math.max(0, Math.floor(x / cell)));
  const ranges = (plan.ranges ?? []).map((r, k) =>
    r.straight ? r : { ...r, spine: curveSpine(r.spine, seed + 900 + k, p => land[at(p)] > 0) },
  );
  ranges.forEach((r, k) => {
    const crestNoise = fbm(seed + 500 + k, { octaves: 4, scale: 4 });
    const height = r.height ?? 0.8,
      half = (r.width ?? 3) / 2;
    for (let i = 0; i < w * h; i++) {
      const p = point(i);
      const near = nearestOnPath(p, r.spine);
      if (near.d > half * 2) continue;
      const fall = Math.max(0, 1 - near.d / (half * 2)) ** 1.6;
      const crest = 1 - Math.abs(crestNoise(p[0], p[1])); // ridged noise: sharp crests, soft valleys
      const add = height * fall * (0.55 + 0.45 * crest);
      elev[i] += add;
      ridge[i] += add;
    }
  });
  // a lone peak: one cone standing over open land (a volcano, an inselberg, a "Lonely Mountain")
  // and a valley: a floor sunk between two walls of high ground (a hidden valley, a dale, a gorge)
  for (const f of plan.features ?? []) {
    if (f.type === 'peak' && f.at) {
      const r = f.size ?? 2.5,
        height = f.height ?? 1;
      for (let i = 0; i < w * h; i++) {
        const d = Math.hypot(point(i)[0] - f.at[0], point(i)[1] - f.at[1]);
        if (d >= r * 1.6) continue;
        const add = height * Math.max(0, 1 - d / (r * 1.6)) ** 1.5;
        elev[i] += add;
        ridge[i] += add;
      }
    }
    if (f.type === 'valley' && Array.isArray(f.path) && f.path.length >= 2) {
      const half = (f.width ?? 4) / 2,
        walls = f.height ?? 0.55;
      for (let i = 0; i < w * h; i++) {
        const near = nearestOnPath(point(i), f.path);
        if (near.d > half * 2.2) continue;
        const t = near.d / half;
        // walls peak just outside the floor and fall away beyond; the floor itself is sunk
        const wall = walls * Math.exp(-(((t - 1.1) / 0.45) ** 2));
        const sink = t < 0.6 ? 1 - 0.6 * (1 - t / 0.6) : 1;
        elev[i] = elev[i] * sink + wall;
        ridge[i] += wall;
      }
    }
  }
  return { w, h, cell, land, elev, ridge, point, ranges };
}

/**
 * A range spine as mountains run: one broad bow (an arc, as island arcs and fold belts are) plus a
 * slower wander, both zero at the ends, so the range still runs from where the plan says to where
 * it says. `onLand(p)` keeps a bent crest from leaving the land (a narrow isthmus): there the bend
 * is halved until it fits. Returns points every half unit.
 */
export function curveSpine(spine, seed, onLand = () => true) {
  const pts = resample(spine, 0.5);
  if (pts.length < 4) return spine;
  const along = [0];
  for (let i = 1; i < pts.length; i++)
    along.push(along[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = along.at(-1);
  const random = rng(seed);
  const bow = (random() < 0.5 ? -1 : 1) * Math.min(4, 0.07 * L);
  const wander = fbm(seed + 1, { octaves: 2, scale: Math.max(3, L / 3) });
  const amp = Math.min(1.5, 0.04 * L) * 2;
  const out = pts.map((p, i) => {
    if (i === 0 || i === pts.length - 1) return p;
    const q = pts[Math.min(pts.length - 1, i + 2)],
      o = pts[Math.max(0, i - 2)];
    const len = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1;
    const nrm = [-(q[1] - o[1]) / len, (q[0] - o[0]) / len];
    const s = along[i] / L;
    const fade = Math.min(1, along[i] / 3, (L - along[i]) / 3);
    let d = bow * Math.sin(Math.PI * s) + amp * wander(p[0], p[1]) * fade;
    let r = [p[0] + nrm[0] * d, p[1] + nrm[1] * d];
    while (!onLand(r) && Math.abs(d) > 0.05) {
      d *= 0.5;
      r = [p[0] + nrm[0] * d, p[1] + nrm[1] * d];
    }
    return r;
  });
  // a light smoothing: the halving above can leave a kink
  return out.map((p, i) =>
    i === 0 || i === out.length - 1
      ? p
      : [
          (out[i - 1][0] + 2 * p[0] + out[i + 1][0]) / 4,
          (out[i - 1][1] + 2 * p[1] + out[i + 1][1]) / 4,
        ],
  );
}
