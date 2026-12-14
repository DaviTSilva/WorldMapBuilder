// Coastlines from a land/sea mask: connected components, marching squares, smoothing, simplification.
// Pure functions on a binary grid (Uint8Array, 1 = land, row-major, w x h). No I/O.
//
// Used by `wmb import-base` (a mask from an image) and meant for the terrain-first generator (a mask
// from a heightmap): in both cases the coast is a level curve, so it has structure at every scale.

/**
 * Labels 4-connected regions of cells whose value is `value`.
 * @returns {{ labels: Int32Array, sizes: number[], touchesEdge: boolean[] }} label -1 = other value
 */
export function components(mask, w, h, value = 1) {
  const labels = new Int32Array(w * h).fill(-1);
  const sizes = [],
    touchesEdge = [];
  const stack = [];
  for (let start = 0; start < w * h; start++) {
    if (mask[start] !== value || labels[start] !== -1) continue;
    const id = sizes.length;
    let size = 0,
      edge = false;
    labels[start] = id;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop();
      size++;
      const x = i % w,
        y = (i / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      for (const j of [
        x > 0 ? i - 1 : -1,
        x < w - 1 ? i + 1 : -1,
        y > 0 ? i - w : -1,
        y < h - 1 ? i + w : -1,
      ])
        if (j >= 0 && mask[j] === value && labels[j] === -1) {
          labels[j] = id;
          stack.push(j);
        }
    }
    sizes.push(size);
    touchesEdge.push(edge);
  }
  return { labels, sizes, touchesEdge };
}

/** 3x3 majority vote, which removes single-cell noise and one-cell-wide slivers. */
export function majority(mask, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let land = 0,
        n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx,
            yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          n++;
          land += mask[yy * w + xx];
        }
      out[y * w + x] = land * 2 > n ? 1 : 0;
    }
  return out;
}

/**
 * Closed outlines of the land cells (marching squares on cell centres, sea assumed outside the grid).
 * A cell (x, y) has its centre at ((x + 0.5) * cell, (y + 0.5) * cell), so the outline of land that
 * reaches the edge of the grid runs exactly along the frame (0 or w * cell).
 * With `field` (one value per cell, the outline being its 0 level), each outline point is placed where
 * the field crosses 0 between the two cell centres instead of half way: smooth curves, no stair steps.
 * @returns {number[][][]} polygons in output units
 */
export function marchingSquares(mask, w, h, cell = 1, field = null) {
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : mask[y * w + x]);
  // edge midpoints, keyed by doubled integer coordinates so they can be matched exactly
  const key = (x2, y2) => `${x2},${y2}`;
  const next = new Map();
  const segment = (a, b) => next.set(key(...a), b);
  // corner order: tl, tr, br, bl around the square whose top-left cell is (x, y)
  for (let y = -1; y < h; y++)
    for (let x = -1; x < w; x++) {
      const tl = at(x, y),
        tr = at(x + 1, y),
        br = at(x + 1, y + 1),
        bl = at(x, y + 1);
      const code = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (code === 0 || code === 15) continue;
      const top = [2 * x + 1, 2 * y],
        right = [2 * x + 2, 2 * y + 1],
        bottom = [2 * x + 1, 2 * y + 2],
        left = [2 * x, 2 * y + 1];
      // segments are oriented with land on the left (counter-clockwise in screen coordinates)
      switch (code) {
        case 1: segment(left, bottom); break; // prettier-ignore
        case 2: segment(bottom, right); break; // prettier-ignore
        case 3: segment(left, right); break; // prettier-ignore
        case 4: segment(right, top); break; // prettier-ignore
        case 5: segment(left, top); segment(right, bottom); break; // prettier-ignore
        case 6: segment(bottom, top); break; // prettier-ignore
        case 7: segment(left, top); break; // prettier-ignore
        case 8: segment(top, left); break; // prettier-ignore
        case 9: segment(top, bottom); break; // prettier-ignore
        case 10: segment(top, right); segment(bottom, left); break; // prettier-ignore
        case 11: segment(top, right); break; // prettier-ignore
        case 12: segment(right, left); break; // prettier-ignore
        case 13: segment(right, bottom); break; // prettier-ignore
        case 14: segment(bottom, left); break; // prettier-ignore
      }
    }
  // where the field crosses 0 on the edge between the two cells an edge key sits between; edges
  // that touch the outside of the grid stay at the midpoint, so land on the frame keeps exact edges
  const crossing = (x2, y2) => {
    const [ax, ay, bx, by] =
      x2 % 2
        ? [(x2 - 1) / 2, y2 / 2, (x2 + 1) / 2, y2 / 2]
        : [x2 / 2, (y2 - 1) / 2, x2 / 2, (y2 + 1) / 2];
    const mid = [((x2 + 1) / 2) * cell, ((y2 + 1) / 2) * cell];
    const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
    if (!inside(ax, ay) || !inside(bx, by)) return mid;
    const fa = field[ay * w + ax],
      fb = field[by * w + bx];
    const t = fa === fb ? 0.5 : Math.min(0.95, Math.max(0.05, fa / (fa - fb)));
    return [(ax + 0.5 + t * (bx - ax)) * cell, (ay + 0.5 + t * (by - ay)) * cell];
  };
  const polygons = [];
  const seen = new Set();
  for (const startKey of next.keys()) {
    if (seen.has(startKey)) continue;
    const ring = [];
    let k = startKey;
    while (k && !seen.has(k)) {
      seen.add(k);
      const [x2, y2] = k.split(',').map(Number);
      // doubled index -> cell-centre coordinates: index i sits at (i + 0.5) * cell, edge at i/2
      ring.push(field ? crossing(x2, y2) : [((x2 + 1) / 2) * cell, ((y2 + 1) / 2) * cell]);
      const to = next.get(k);
      k = to ? key(...to) : null;
    }
    if (ring.length >= 3) polygons.push(ring);
  }
  return polygons;
}

/** Chaikin corner cutting on a closed ring; points for which `pinned` is true are kept as they are. */
export function chaikin(ring, pinned = () => false) {
  const out = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i],
      b = ring[(i + 1) % n];
    if (pinned(a)) out.push(a);
    if (pinned(a) && pinned(b)) continue;
    out.push(
      [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
      [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75],
    );
  }
  return out;
}

/** Douglas-Peucker on a closed ring (pinned points are always kept). */
export function simplifyRing(ring, tolerance, pinned = () => false) {
  if (ring.length <= 4) return ring;
  // split at the two mutually farthest-ish points so the ring becomes two open polylines
  let far = 0;
  for (let i = 1; i < ring.length; i++)
    if (dist2(ring[0], ring[i]) > dist2(ring[0], ring[far])) far = i;
  const first = simplifyLine(ring.slice(0, far + 1), tolerance, pinned);
  const second = simplifyLine([...ring.slice(far), ring[0]], tolerance, pinned);
  return [...first.slice(0, -1), ...second.slice(0, -1)];
}

function simplifyLine(pts, tolerance, pinned) {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  // anchors: both ends, and every point where the line leaves or reaches the frame (a pinned point
  // with an unpinned neighbour). Points between anchors are simplified normally; points running
  // along the frame are collinear, so only the frame corners survive.
  const anchors = [0];
  for (let i = 1; i < pts.length - 1; i++)
    if (pinned(pts[i]) && (!pinned(pts[i - 1]) || !pinned(pts[i + 1]))) anchors.push(i);
  anchors.push(pts.length - 1);
  const stack = [];
  for (let k = 0; k < anchors.length; k++) {
    keep[anchors[k]] = 1;
    if (k) stack.push([anchors[k - 1], anchors[k]]);
  }
  while (stack.length) {
    const [s, e] = stack.pop();
    let max = -1,
      index = -1;
    for (let i = s + 1; i < e; i++) {
      const d = segDist(pts[i], pts[s], pts[e]);
      if (d > max) [max, index] = [d, i];
    }
    if (index > 0 && max > tolerance) {
      keep[index] = 1;
      stack.push([s, index], [index, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

function segDist(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/**
 * Cells whose centre is inside the polygons (even-odd rule, scanline): 1 = inside.
 * @param {number[][][]} polys  rings in map units
 */
export function rasterize(polys, w, h, cell) {
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const cy = (y + 0.5) * cell;
    const xs = [];
    for (const poly of polys)
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [x1, y1] = poly[j],
          [x2, y2] = poly[i];
        if (y1 > cy !== y2 > cy) xs.push(x1 + ((cy - y1) * (x2 - x1)) / (y2 - y1));
      }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k] / cell - 0.5)),
        to = Math.min(w - 1, Math.floor(xs[k + 1] / cell - 0.5));
      for (let x = from; x <= to; x++) mask[y * w + x] = 1;
    }
  }
  return mask;
}

/**
 * Distance (map units) from every cell to the nearest cell where `source[i]` is set: a two-pass
 * chamfer transform, within ~4 % of the Euclidean distance.
 */
export function chamfer(source, w, h, cell) {
  const D = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) D[i] = source[i] ? 0 : Infinity;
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
  return D;
}
