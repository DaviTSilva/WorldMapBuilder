// Drainage network (T8): the unnamed streams that feed the named rivers.
//
// A plan names the rivers the story knows; a real basin has hundreds of branches. Water runs downhill
// over the heightmap (priority flood, so pits drain too) to the sea or to a named river, collecting
// the rain of every cell it crosses. Where the collected water passes a threshold a stream is drawn,
// so wet land (a rainforest basin) gets a dense network and a desert almost none, as in reality.
// Streams are world.json rivers with no name and `stream: true`; each ends on the sea, a lake, a
// named river or another stream.
import { dist } from '../core/geometry.mjs';
import { components } from '../core/contour.mjs';
import { smoothLine, meander, reachSea, nearestPointOn, cellOf } from './rivers.mjs';

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];

/** Default tuning: collected rain (units² × rain 0..1) for a stream, shortest stream drawn. */
export const DRAINAGE = { threshold: 9, minLength: 2.5, max: 160 };

/**
 * @param {object} field   height field
 * @param {object[]} rivers  finished world.json rivers (named rivers and delta channels)
 * @param {object} options
 * @param {Float32Array} [options.rain]  rain per cell (climate); uniform 0.6 without a climate
 * @param {object[]} [options.lakes]     world.json lakes (streams may end in them)
 * @param {number} options.seed
 * @param {(p: number[]) => boolean} options.onLand  inside the traced coast
 * @returns {object[]} streams, as world.json rivers
 */
export function drainageNetwork(field, rivers, { rain, lakes = [], seed, onLand, ...tune }) {
  const { threshold, minLength, max } = { ...DRAINAGE, ...tune };
  const { w, h, cell, land, elev } = field;
  const n = w * h;
  const wet = i => (rain ? Math.max(0, rain[i]) : 0.6);

  // outlets: the sea, lakes, the cells along every drawn river (the network converges on them) and
  // land on the frame edge
  const owner = new Int32Array(n).fill(-1); // index into `lines` of the river a cell belongs to
  const lines = rivers.filter(r => r.path?.length > 1).map(r => r.path);
  lines.forEach((path, k) => {
    for (let s = 0; s < path.length - 1; s++) {
      const [a, b] = [path[s], path[s + 1]];
      const steps = Math.ceil(dist(a, b) / (cell * 0.5)) + 1;
      for (let t = 0; t <= steps; t++) {
        const i = cellOf(field, [
          a[0] + ((b[0] - a[0]) * t) / steps,
          a[1] + ((b[1] - a[1]) * t) / steps,
        ]);
        if (owner[i] < 0) owner[i] = k;
      }
    }
  });
  // water bodies under 1 unit² are pits of the noise, not sea: the traced coast drops them too
  const water = new Uint8Array(n);
  for (let i = 0; i < n; i++) water[i] = land[i] <= 0 ? 1 : 0;
  const { labels, sizes } = components(water, w, h, 1);
  const minWater = 1 / (cell * cell);
  const sea = i => water[i] === 1 && sizes[labels[i]] >= minWater;
  // land on the frame's edge drains off the map (the land goes on past it)
  const edge = i => {
    const x = i % w,
      y = (i / w) | 0;
    return land[i] > 0 && (x === 0 || y === 0 || x === w - 1 || y === h - 1);
  };
  const inLake = p => lakes.some(l => dist(p, [l.x, l.y]) <= Math.max(l.rx ?? 1, l.ry ?? 0.6));

  // priority flood: every land cell drains to the neighbour it was reached from
  const receiver = new Int32Array(n).fill(-1);
  const seen = new Uint8Array(n);
  const order = [];
  const heap = [];
  const push = (pr, i) => {
    heap.push([pr, i]);
    for (let k = heap.length - 1; k > 0;) {
      const up = (k - 1) >> 1;
      if (heap[up][0] <= heap[k][0]) break;
      [heap[up], heap[k]] = [heap[k], heap[up]];
      k = up;
    }
  };
  const pop = () => {
    const top = heap[0],
      last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ;) {
        const l = 2 * k + 1,
          r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  const outlet = new Uint8Array(n);
  for (let i = 0; i < n; i++)
    if (sea(i) || owner[i] >= 0 || inLake(field.point(i)) || edge(i)) {
      outlet[i] = 1;
      seen[i] = 1;
      push(sea(i) ? -1 : -0.5, i);
    }
  while (heap.length) {
    const [pr, i] = pop();
    if (!outlet[i]) order.push(i);
    const x = i % w,
      y = (i / w) | 0;
    for (const [dx, dy] of STEPS) {
      const nx = x + dx,
        ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (seen[j]) continue;
      seen[j] = 1;
      receiver[j] = i;
      push(Math.max(elev[j], pr + 1e-5), j);
    }
  }

  // collected rain, upstream first
  const acc = new Float32Array(n);
  const area = cell * cell;
  for (const i of order) acc[i] += wet(i) * area;
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k];
    if (receiver[i] >= 0 && !outlet[receiver[i]]) acc[receiver[i]] += acc[i];
  }

  // heads: stream cells no other stream cell drains into; the highest first, so the longest
  // stream owns its trunk and the others join it
  const stream = i => !outlet[i] && acc[i] >= threshold;
  const fed = new Uint8Array(n);
  for (const i of order) if (stream(i) && receiver[i] >= 0) fed[receiver[i]] = 1;
  const heads = order.filter(i => stream(i) && !fed[i]).sort((a, b) => elev[b] - elev[a]);

  const claimed = new Int32Array(n).fill(-1); // index into `out` of the stream owning a cell
  const out = [];
  for (const head of heads) {
    if (out.length >= max) break;
    const cells = [];
    let i = head;
    while (i >= 0 && !outlet[i] && claimed[i] < 0) {
      cells.push(i);
      i = receiver[i];
    }
    if (!cells.length) continue;
    const pts = cells.map(c => field.point(c));
    if (i >= 0) pts.push(field.point(i)); // the outlet or junction cell
    const length = pts.slice(1).reduce((s, q, k) => s + dist(pts[k], q), 0);
    if (length < minLength) continue;
    const k = out.length;
    for (const c of cells) claimed[c] = k;

    let path = meander(smoothLine(pts, 3), {
      seed: seed + 7000 + k * 13,
      onLand,
      scale: 0.45,
    });
    // end exactly on what it flows into
    if (i >= 0 && claimed[i] >= 0)
      path = [...path.slice(0, -1), nearestPointOn(out[claimed[i]].path, path.at(-1))];
    else if (i >= 0 && owner[i] >= 0)
      path = [...path.slice(0, -1), nearestPointOn(lines[owner[i]], path.at(-1))];
    else if (i >= 0 && sea(i)) path = reachSea(path, onLand);
    out.push({ name: '', major: false, stream: true, path: path.map(q => q.map(round)) });
  }
  return out;
}

const round = v => Math.round(v * 100) / 100;
