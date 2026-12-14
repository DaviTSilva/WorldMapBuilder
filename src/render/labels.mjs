// Label placement.
//
// A greedy, priority-ordered layout: every placed element reserves an axis-aligned box, and each new
// label tries a list of candidate positions, taking the first (or least-colliding) free one.
// Order is the priority: map furniture and point symbols first, then city names (capitals first),
// then names along mountain ranges and rivers, lakes, seas, nations, regions.
// Greedy placement is not optimal, but it is fast (tens of milliseconds), predictable and easy to tune,
// and the few labels it cannot place cleanly are counted in `stats.forced` so quality can be measured.
import {
  horizontalRun,
  bounds,
  pointInPoly,
  smoothPathD,
  pointAlong,
  pathLength,
  distToPolyline,
} from '../core/geometry.mjs';
import { esc, f2, textWidth, textAttrs, citySymbol, landmarkSymbol } from './svg.mjs';

const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** Registry of occupied boxes (map units), with placement statistics. */
export class LabelLayout {
  constructor(width, height, margin = 0.4) {
    this.width = width;
    this.height = height;
    this.margin = margin;
    this.boxes = [];
    // forced: labels that collide with something placed earlier; overflow: nation names wider than their land
    this.stats = { placed: 0, forced: 0, forcedLabels: [], overflow: [] };
  }

  isFree(box) {
    const m = this.margin;
    return (
      box.x0 >= m &&
      box.y0 >= m &&
      box.x1 <= this.width - m &&
      box.y1 <= this.height - m &&
      !this.boxes.some(other => overlaps(other, box))
    );
  }

  reserve(box) {
    this.boxes.push(box);
    return box;
  }

  /** Records the outcome of placing one label (`clean` = no collision with anything placed before). */
  count(clean, label) {
    this.stats.placed++;
    if (clean) return;
    this.stats.forced++;
    this.stats.forcedLabels.push(label);
  }
}

const boxAround = ([x, y], w, h) => ({
  x0: x - w / 2,
  y0: y - h / 2,
  x1: x + w / 2,
  y1: y + h / 2,
});

// ---- cities --------------------------------------------------------------------------------------

/** City symbol + name (+ optional subtitle) on the first free side; the world can request a side. */
/**
 * Places the label of a point feature on its preferred side, or on the first free side, and returns
 * { x, y, anchor } for its first baseline. `height` covers every line of the label.
 */
function placeBeside(layout, item, { width, height, size, gap = 0.75 }) {
  const candidates = {
    right: [item.x + gap, item.y - height / 2, 'start'],
    left: [item.x - gap - width, item.y - height / 2, 'end'],
    above: [item.x - width / 2, item.y - gap - height, 'middle'],
    below: [item.x - width / 2, item.y + gap, 'middle'],
  };
  const sides = [item.side, 'right', 'left', 'above', 'below'].filter(
    (side, i, all) => candidates[side] && all.indexOf(side) === i,
  );
  const boxFor = side => {
    const [x0, y0, anchor] = candidates[side];
    return { box: { x0, y0, x1: x0 + width, y1: y0 + height }, anchor };
  };
  let pick = sides.map(boxFor).find(c => layout.isFree(c.box));
  layout.count(!!pick, item.name);
  pick ??= boxFor(sides[0]);
  layout.reserve(pick.box);

  const { box, anchor } = pick;
  const x = anchor === 'start' ? box.x0 : anchor === 'end' ? box.x1 : (box.x0 + box.x1) / 2;
  return { x, y: box.y0 + size * 0.95, anchor };
}

export function placeCity(layout, city) {
  const size = city.capital ? 1.05 : 0.9;
  const width = Math.max(
      textWidth(city.name, size, 0, 0.56),
      city.sub ? textWidth(city.sub, 0.72, 0, 0.5) : 0,
    ),
    height = size * 1.15 + (city.sub ? 0.85 : 0);
  const { x, y, anchor } = placeBeside(layout, city, { width, height, size });
  const style = {
    sans: true,
    w: city.capital ? 700 : 600,
    fill: '#111',
    halo: 'rgba(255,255,255,0.88)',
  };
  const sub = city.sub
    ? `<text x="${f2(x)}" y="${f2(y + 0.85)}" text-anchor="${anchor}" ${textAttrs(0.72, { ...style, italic: true })}>${esc(city.sub)}</text>`
    : '';
  return (
    `<g id="city-${esc(city.id || city.name)}">${citySymbol(city.x, city.y, city.capital)}` +
    `<text x="${f2(x)}" y="${f2(y)}" text-anchor="${anchor}" ${textAttrs(size, style)}>${esc(city.name)}</text>` +
    `${sub}</g>`
  );
}

/** Landmarks (forts, ruins, temples, battlefields...): a small symbol and an italic label beside it. */
export function placeLandmark(layout, landmark) {
  const size = 0.72;
  const symbol = landmarkSymbol(landmark.kind, landmark.x, landmark.y, 1.35);
  if (!landmark.name) return symbol;
  const width = textWidth(landmark.name, size, 0, 0.5),
    height = size * 1.15;
  const { x, y, anchor } = placeBeside(layout, landmark, { width, height, size, gap: 0.75 });
  const style = {
    sans: true,
    italic: true,
    w: 600,
    fill: '#2a2118',
    halo: 'rgba(255,255,255,0.85)',
  };
  return `<g>${symbol}<text x="${f2(x)}" y="${f2(y)}" text-anchor="${anchor}" ${textAttrs(size, style)}>${esc(landmark.name)}</text></g>`;
}

/** Named roads and sea lanes: small italic text along the route. */
export function routeLabel(placeOnPath, route, theme) {
  const sea = route.kind === 'sea';
  const style = sea
    ? { fill: theme.sea, halo: 'rgba(20,40,60,0.45)', italic: true, ls: 0.06 }
    : { fill: '#4a3420', halo: 'rgba(255,255,255,0.75)', italic: true, ls: 0.04 };
  return placeOnPath(route.path, route.name, 0.62, style, [
    [0.3, 0.7],
    [0.1, 0.5],
    [0.5, 0.9],
  ]);
}

// ---- text along a path (mountain ranges, rivers) ------------------------------------------------

/** The part of polyline `pts` between fractions a and b of its length. */
function subPath(pts, a, b) {
  const start = pointAlong(pts, a).p,
    end = pointAlong(pts, b).p,
    total = pathLength(pts);
  const middle = [];
  let travelled = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) travelled += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const t = travelled / total;
    if (t > a + 1e-6 && t < b - 1e-6) middle.push(pts[i]);
  }
  return [start, ...middle, end];
}

/**
 * Creates a path-label placer. Labels are curved along the feature: the placer scans windows of the
 * path (preferred ones first, then sliding windows of several lengths) and keeps the one whose 10
 * sample boxes hit the fewest reserved boxes. If every window on the feature collides, the label is
 * tried slightly above and then below it, like a cartographer would. The chosen curve goes to `defs`.
 *
 * Curved text is emitted in a x10 coordinate space inside scale(0.1): resvg mis-spaces glyphs on a
 * textPath when font sizes are tiny user units (~1), which map units are.
 */
export function pathLabeler(layout, defs) {
  let nextId = 0;
  return (path, text, size, style, preferredWindows) => {
    let pts = path.map(p => p.slice());
    if (pts[0][0] > pts.at(-1)[0]) pts.reverse(); // always read left to right
    const width = textWidth(text, size, style.ls || 0, 0.6);
    // A feature shorter than its name would clip the text at the path's end: extend it straight
    // out at both ends so the whole name fits.
    if (pathLength(pts) < width * 1.1) pts = extendEnds(pts, (width * 1.1 - pathLength(pts)) / 2);
    const total = pathLength(pts);

    const windows = [...preferredWindows];
    for (const span of [0.9, 0.7, 0.55, 0.45, 0.35])
      for (let a = 0; a + span <= 1.001; a += 0.05)
        windows.push([+a.toFixed(2), +(a + span).toFixed(2)]);

    const fits = win => total * (win[1] - win[0]) >= width * 1.05;
    const fallback = fits(preferredWindows[0]) ? preferredWindows[0] : [0, 1];
    let best = { line: subPath(pts, ...fallback), hits: Infinity, boxes: [] };
    search: for (const offset of [0, -size * 1.4, size * 1.6, -size * 2.6, size * 3]) {
      for (const win of windows) {
        if (!fits(win) && win !== fallback) continue;
        const line = subPath(pts, win[0], win[1]).map(p => [p[0], p[1] + offset]);
        const boxes = [];
        for (let i = 0; i <= 9; i++) {
          const q = pointAlong(line, i / 9).p;
          boxes.push({
            x0: q[0] - width / 18 - 0.2,
            y0: q[1] - size * 1.1,
            x1: q[0] + width / 18 + 0.2,
            y1: q[1] + size * 0.4,
          });
        }
        const hits = boxes.filter(b => !layout.isFree(b)).length;
        if (hits < best.hits) best = { line, hits, boxes };
        if (!hits) break search;
      }
    }
    best.boxes.forEach(b => layout.reserve(b));
    layout.count(best.hits === 0, text);

    const id = `p${nextId++}`;
    const curve = best.line.map(p => [p[0] * 10, p[1] * 10]);
    defs.push(`<path id="${id}" d="${smoothPathD(curve)}"/>`);
    return `<g transform="scale(0.1)"><text ${textAttrs(size, { ...style, k: 10 })}><textPath href="#${id}" startOffset="50%" text-anchor="middle"><tspan dy="${f2(-size * 2.5)}">${esc(text)}</tspan></textPath></text></g>`;
  };
}

/** Prolongs a polyline by `by` units at each end, along its first and last segments. */
function extendEnds(pts, by) {
  const out = pts.map(p => p.slice());
  const push = (from, to) => {
    const dx = to[0] - from[0],
      dy = to[1] - from[1],
      len = Math.hypot(dx, dy) || 1;
    return [to[0] + (dx / len) * by, to[1] + (dy / len) * by];
  };
  out[0] = push(pts[1], pts[0]);
  out[out.length - 1] = push(pts.at(-2), pts.at(-1));
  return out;
}

/** Range names: italic, letter-spaced, sized to the range's length. */
export function mountainLabel(placeOnPath, range, theme) {
  const ls = 0.15,
    length = pathLength(range.path),
    size = Math.max(0.7, Math.min(1.0, (length * 0.8) / (range.name.length * (0.6 + ls))));
  return placeOnPath(
    range.path,
    range.name,
    size,
    { fill: theme.relief, halo: theme.reliefHalo, italic: true, ls },
    [
      [0.08, 0.92],
      [0, 0.6],
      [0.4, 1],
    ],
  );
}

/** River names: follow the middle stretch of the river where possible. */
export function riverLabel(placeOnPath, river, theme) {
  const halfLength = pathLength(river.path) * 0.5,
    size = Math.max(0.55, Math.min(0.85, halfLength / (river.name.length * 0.52)));
  const style = { fill: theme.river, halo: 'rgba(255,255,255,0.7)', italic: true, ls: 0.04 };
  return placeOnPath(river.path, river.name, size, style, [
    [0.25, 0.75],
    [0.05, 0.5],
    [0.5, 0.95],
    [0.35, 0.85],
    [0.1, 0.6],
  ]);
}

/** Currents and trenches are named along their line, in the sea-label colour. */
export function seaLineLabel(placeOnPath, feature, theme) {
  const style = { fill: theme.sea, halo: 'rgba(11,30,46,0.45)', italic: true, ls: 0.08 };
  return placeOnPath(feature.path, feature.name, 0.72, style, [
    [0.2, 0.8],
    [0.05, 0.6],
    [0.4, 0.95],
  ]);
}

// ---- point labels: lakes, seas, regions -----------------------------------------------------------

export function lakeLabel(layout, lake, theme) {
  const size = 0.7,
    width = textWidth(lake.name, size, 0, 0.5),
    rx = lake.rx ?? 1,
    ry = lake.ry ?? 0.6;
  // [anchor, text x, baseline y, box left]
  const options = [
    ['start', lake.x + rx + 0.3, lake.y + 0.25, lake.x + rx + 0.3],
    ['end', lake.x - rx - 0.3, lake.y + 0.25, lake.x - rx - 0.3 - width],
    ['middle', lake.x, lake.y + ry + 1.1, lake.x - width / 2],
    ['middle', lake.x, lake.y - ry - 0.5, lake.x - width / 2],
  ];
  const boxOf = o => ({ x0: o[3], y0: o[2] - 0.7, x1: o[3] + width, y1: o[2] + 0.3 });
  const free = options.find(o => layout.isFree(boxOf(o)));
  layout.count(!!free, lake.name);
  const [anchor, x, y] = free || options[0];
  layout.reserve(boxOf(free || options[0]));
  return `<text x="${f2(x)}" y="${f2(y)}" text-anchor="${anchor}" ${textAttrs(size, { fill: theme.river, halo: 'rgba(255,255,255,0.7)', italic: true })}>${esc(lake.name)}</text>`;
}

const SEA_TYPE = { large: [2.0, 0.25], medium: [1.45, 0.22], small: [1.05, 0.18] }; // [size, letter-spacing]
const SEA_NUDGES = [
  [0, 0],
  [0, -3],
  [0, 3],
  [-4, 0],
  [4, 0],
  [-4, -3],
  [4, 3],
  [-4, 3],
  [4, -3],
  [0, -6],
  [0, 6],
];

/** Sea names stay at sea: the requested point, or the nearest nudge that is off land and free. */
export function seaLabel(layout, sea, theme, landTest) {
  const [size, ls] = SEA_TYPE[sea.size] || SEA_TYPE.medium,
    vertical = Math.abs(sea.rotation || 0) % 180 === 90,
    width = textWidth(sea.name, size, ls, 0.5);
  const [w, h] = vertical ? [size * 0.8, width] : [width, size * 0.8];
  let at = null;
  for (const [dx, dy] of SEA_NUDGES) {
    const q = [sea.x + dx, sea.y + dy];
    if (!landTest.inLand(q) && layout.isFree(boxAround(q, w, h))) {
      at = q;
      break;
    }
  }
  layout.count(!!at, sea.name);
  at ??= [sea.x, sea.y];
  layout.reserve(boxAround(at, w, h));
  const rotate = sea.rotation
    ? ` transform="rotate(${sea.rotation} ${f2(at[0])} ${f2(at[1])})"`
    : '';
  return `<text x="${f2(at[0])}" y="${f2(at[1])}" text-anchor="middle" dominant-baseline="middle"${rotate} ${textAttrs(size, { fill: theme.sea, italic: true, ls, w: 500, shadow: true })}>${esc(sea.name)}</text>`;
}

const REGION_NUDGES = [
  [0, 0],
  [0, -1.5],
  [0, 1.5],
  [-3, 0],
  [3, 0],
  [0, -3],
  [0, 3],
  [-5, 0],
  [5, 0],
  [-3, -2],
  [3, 2],
];

export function regionLabel(layout, region, theme) {
  const size = 1.05,
    ls = 0.4,
    width = textWidth(region.name, size, ls, 0.5);
  let at = null;
  for (const [dx, dy] of REGION_NUDGES) {
    const q = [region.x + dx, region.y + dy];
    if (layout.isFree(boxAround(q, width, 1.4))) {
      at = q;
      break;
    }
  }
  layout.count(!!at, region.name);
  at ??= [region.x, region.y];
  layout.reserve(boxAround(at, width, 1.4));
  const rotate = region.rotation ? ` transform="rotate(${region.rotation} ${at[0]} ${at[1]})"` : '';
  return `<text x="${f2(at[0])}" y="${f2(at[1])}" text-anchor="middle" dominant-baseline="middle"${rotate} ${textAttrs(size, { fill: theme.relief, halo: theme.reliefHalo, italic: true, ls })}>${esc(region.name)}</text>`;
}

// ---- nation names -----------------------------------------------------------------------------------

/**
 * Nation names go where they can be largest: candidate points are ranked by clearance (distance to the
 * nation's border and the coast); for each, the label is sized to the horizontal run of land inside the
 * nation, wrapped to two lines when that is larger, and must fit with all four corners inside.
 */
export function nationLabel(layout, nation, theme, landTest) {
  const inside = p => pointInPoly(p, nation.polygon) && landTest.inLand(p);
  const ls = 0.3,
    words = nation.name.split(/\s+/),
    edges = [nation.polygon, ...landTest.polys];

  const fit = p => {
    const available = horizontalRun(p, inside, 70, 0.4).width;
    let lines = [nation.name],
      size = Math.min(2.4, available / (nation.name.length * (0.62 + ls)));
    if (size < 1.3 && words.length > 1) {
      const half = Math.ceil(words.length / 2),
        first = words.slice(0, half).join(' '),
        second = words.slice(half).join(' ');
      const wrapped = Math.min(
        2.2,
        available / (Math.max(first.length, second.length) * (0.62 + ls)),
      );
      if (wrapped > size) {
        size = wrapped;
        lines = [first, second];
      }
    }
    size = Math.max(0.8, size);
    const width = Math.max(...lines.map(l => textWidth(l, size, ls, 0.62))),
      height = size * 1.1 * lines.length;
    const box = boxAround(p, width, height);
    const corners = [
      [box.x0, box.y0],
      [box.x1, box.y0],
      [box.x0, box.y1],
      [box.x1, box.y1],
    ];
    return {
      p,
      size,
      lines,
      height,
      box,
      fits: available >= width * 0.92 && corners.every(inside),
    };
  };

  let chosen;
  if (nation.labelAt) chosen = fit(nation.labelAt);
  else {
    const bb = bounds(nation.polygon),
      candidates = [];
    for (let y = Math.max(0, bb.y0); y <= Math.min(layout.height, bb.y1); y += 1)
      for (let x = Math.max(0, bb.x0); x <= Math.min(layout.width, bb.x1); x += 1) {
        const p = [x, y];
        if (inside(p))
          candidates.push({
            p,
            clearance: Math.min(...edges.map(e => distToPolyline(p, e, true))),
          });
      }
    candidates.sort((a, b) => b.clearance - a.clearance);
    let best = null;
    for (const c of candidates.filter((_, i) => i % 3 === 0).slice(0, 320)) {
      const f = fit(c.p);
      if (!layout.isFree(f.box)) continue;
      const score = f.size * (f.fits ? 1 : 0.55) + c.clearance * 0.02;
      if (!best || score > best.score) best = { ...f, score };
    }
    chosen = best || (candidates[0] && fit(candidates[0].p));
  }
  if (!chosen) return '';
  layout.count(chosen.score !== undefined || !!nation.labelAt, nation.name); // fallback = collision
  if (!chosen.fits) layout.stats.overflow.push(nation.name);
  layout.reserve(chosen.box);

  const style = { fill: theme.land, halo: theme.landHalo, ls, w: 600 };
  const top = chosen.p[1] - chosen.height / 2;
  const tspans = chosen.lines
    .map(
      (line, i) =>
        `<tspan x="${f2(chosen.p[0])}" y="${f2(top + chosen.size * (0.85 + 1.1 * i))}">${esc(line)}</tspan>`,
    )
    .join('');
  return `<text text-anchor="middle" ${textAttrs(chosen.size, style)}>${tspans}</text>`;
}
