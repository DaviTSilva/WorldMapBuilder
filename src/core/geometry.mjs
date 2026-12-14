// Pure 2-D geometry shared by the validator, the sketch and the final composer.
// Points are [x, y] arrays in map units (see core/schema.mjs). No dependencies, no I/O.

export function rng(seed = 1) {
  // mulberry32: small, fast, deterministic
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function pointInPoly([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i],
      [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function distToSeg(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function distToPolyline(p, pts, closed = false) {
  let d = Infinity;
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++)
    d = Math.min(d, distToSeg(p, pts[i], pts[(i + 1) % n]));
  return d;
}

export function polyArea(poly) {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(s) / 2;
}

export function bounds(pts) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

function segCross(a, b, c, d) {
  // proper intersection (shared endpoints do not count)
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(a, b, c),
    d2 = o(a, b, d),
    d3 = o(c, d, a),
    d4 = o(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Does segment a-b pass through the axis-aligned box {x0, y0, x1, y1}? (Liang-Barsky clipping) */
export function segmentHitsBox(a, b, box) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  let t0 = 0,
    t1 = 1;
  for (const [p, q] of [
    [-dx, a[0] - box.x0],
    [dx, box.x1 - a[0]],
    [-dy, a[1] - box.y0],
    [dy, box.y1 - a[1]],
  ]) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

/** Does any segment of polyline `pts` pass through the box? */
export const polylineHitsBox = (pts, box) =>
  pts.some((p, i) => i > 0 && segmentHitsBox(pts[i - 1], p, box));

/** Returns the first pair of crossing edges of a closed polygon, or null. */
export function selfIntersection(poly) {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segCross(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return [i, j];
    }
  }
  return null;
}

/** Midpoint-displacement coastline. Edges lying on the map frame are left straight. */
export function roughen(poly, { levels = 4, amp = 0.22, seed = 7, W = 100, H = 56.25 } = {}) {
  const rnd = rng(seed);
  const eps = 0.01;
  const onFrame = (a, b) =>
    (a[0] <= eps && b[0] <= eps) ||
    (a[0] >= W - eps && b[0] >= W - eps) ||
    (a[1] <= eps && b[1] <= eps) ||
    (a[1] >= H - eps && b[1] >= H - eps);
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    let seg = [a, b];
    if (!onFrame(a, b)) {
      for (let l = 0; l < levels; l++) {
        const next = [seg[0]];
        for (let j = 0; j < seg.length - 1; j++) {
          const p = seg[j],
            q = seg[j + 1];
          const dx = q[0] - p[0],
            dy = q[1] - p[1];
          const len = Math.hypot(dx, dy) || 1e-9;
          const off = (rnd() - 0.5) * len * amp;
          next.push(
            [(p[0] + q[0]) / 2 - (dy / len) * off, (p[1] + q[1]) / 2 + (dx / len) * off],
            q,
          );
        }
        seg = next;
      }
    }
    out.push(...seg.slice(0, -1));
  }
  return out;
}

/** Resample a polyline at roughly even spacing. */
export function resample(pts, step) {
  const out = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    const len = dist(a, b);
    let t = step - carry;
    while (t <= len) {
      out.push([a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len]);
      t += step;
    }
    carry = len - (t - step);
  }
  return out;
}

export const pathLength = pts => pts.slice(1).reduce((s, p, i) => s + dist(pts[i], p), 0);

/** Point at fraction f (0..1) of a polyline, with the local tangent angle in degrees. */
export function pointAlong(pts, f) {
  const total = pathLength(pts);
  let target = total * f;
  for (let i = 1; i < pts.length; i++) {
    const l = dist(pts[i - 1], pts[i]);
    if (target <= l || i === pts.length - 1) {
      const t = l ? Math.min(1, target / l) : 0;
      return {
        p: [
          pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t,
          pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t,
        ],
        angle: (Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]) * 180) / Math.PI,
      };
    }
    target -= l;
  }
  return { p: pts[0], angle: 0 };
}

/** Catmull-Rom spline through the points, as an SVG path 'd' (points already in output units). */
export function smoothPathD(pts, tension = 0.5) {
  if (pts.length < 3) return 'M' + pts.map(p => p.map(v => +v.toFixed(2)).join(',')).join(' L');
  const f = v => +v.toFixed(2);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i],
      p1 = pts[i],
      p2 = pts[i + 1],
      p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + ((p2[0] - p0[0]) * tension) / 3, p1[1] + ((p2[1] - p0[1]) * tension) / 3];
    const c2 = [p2[0] - ((p3[0] - p1[0]) * tension) / 3, p2[1] - ((p3[1] - p1[1]) * tension) / 3];
    d += ` C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
}

export const polyD = pts =>
  'M' + pts.map(p => `${+p[0].toFixed(2)},${+p[1].toFixed(2)}`).join(' L') + ' Z';

/** Horizontal run (in units) around p where inside() holds. */
export function horizontalRun(p, inside, max = 60, step = 0.5) {
  let l = 0,
    r = 0;
  while (l < max && inside([p[0] - l - step, p[1]])) l += step;
  while (r < max && inside([p[0] + r + step, p[1]])) r += step;
  return { left: l, right: r, width: l + r };
}

/**
 * International borders, derived from the nation polygons instead of being drawn separately:
 * an edge of nation A that lies (within `tol`) on the outline of nation B is a shared border.
 * Shared edges are then chained into continuous polylines so dashes flow along the border.
 * @returns {{ a: string, b: string, line: [number, number][] }[]}
 */
export function deriveBorders(nations, tol = 0.35) {
  // 1. collect shared edges, grouped by the pair of nations they separate
  const edgesByPair = new Map();
  nations.forEach((nation, i) => {
    const poly = nation.polygon;
    for (let k = 0; k < poly.length; k++) {
      const p = poly[k],
        q = poly[(k + 1) % poly.length];
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      for (let j = i + 1; j < nations.length; j++) {
        const other = nations[j].polygon;
        const shared =
          distToPolyline(mid, other, true) < tol &&
          distToPolyline(p, other, true) < tol * 1.6 &&
          distToPolyline(q, other, true) < tol * 1.6;
        if (shared) {
          const key = `${nation.id}|${nations[j].id}`;
          if (!edgesByPair.has(key)) edgesByPair.set(key, []);
          edgesByPair.get(key).push([p, q]);
          break;
        }
      }
    }
  });

  // 2. chain the edges of each pair into as few polylines as possible
  const same = (u, v) => dist(u, v) < 1e-6;
  const borders = [];
  for (const [key, pool] of edgesByPair) {
    const [a, b] = key.split('|');
    while (pool.length) {
      const line = pool.pop();
      for (let grew = true; grew;) {
        grew = false;
        for (let i = 0; i < pool.length; i++) {
          const [u, v] = pool[i];
          if (same(line.at(-1), u)) line.push(v);
          else if (same(line.at(-1), v)) line.push(u);
          else if (same(line[0], v)) line.unshift(u);
          else if (same(line[0], u)) line.unshift(v);
          else continue;
          pool.splice(i, 1);
          grew = true;
          break;
        }
      }
      borders.push({ a, b, line });
    }
  }
  return borders;
}

/**
 * Smooth 2-D value noise in [-1, 1] (bilinear on a seeded lattice, smoothstep-eased). Cheap and
 * deterministic: enough to bend outlines organically, not meant for terrain detail.
 */
export function valueNoise(seed = 1) {
  const hash = (i, j) => {
    let h = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const ease = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    const u = ease(x - i),
      v = ease(y - j);
    const a = hash(i, j),
      b = hash(i + 1, j),
      c = hash(i, j + 1),
      d = hash(i + 1, j + 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
  };
}

/**
 * Domain-warps a closed outline: resamples it every `step` units and moves each point by two
 * octaves of smooth noise (amplitude `amp`, feature size `scale`). Unlike midpoint displacement,
 * this bends long straight edges into large curves, so a rectangle stops reading as one.
 */
export function warpPolygon(poly, { amp = 1, scale = 5, seed = 1, step = 0.5 } = {}) {
  const nx = valueNoise(seed),
    ny = valueNoise(seed + 7919);
  const ring = resample([...poly, poly[0]], step).slice(0, -1);
  return ring.map(([x, y]) => [
    x + amp * (nx(x / scale, y / scale) + 0.5 * nx((2 * x) / scale, (2 * y) / scale)),
    y + amp * (ny(x / scale, y / scale) + 0.5 * ny((2 * x) / scale, (2 * y) / scale)),
  ]);
}
