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
  resample,
  dist,
  polylineHitsBox,
} from '../core/geometry.mjs';
import { esc, f2, textWidth, textAttrs, citySymbol, landmarkSymbol } from './svg.mjs';
import { regionType, CAPS_WIDTH } from './areas.mjs';

const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const grow = (b, d) => ({ x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d });

/**
 * Minimum clearance (map units) between a label and any text or point symbol already placed. Text
 * never overlaps text: a name that can only be set on top of another is left out and reported.
 */
export const LABEL_GAP = 0.18;
/** Two area names end to end closer than this (map units) read as one name. */
const IN_LINE_GAP = 1.5;

/** Registry of occupied boxes (map units), with placement statistics. */
export class LabelLayout {
  constructor(width, height, margin = 0.4) {
    this.width = width;
    this.height = height;
    this.margin = margin;
    this.boxes = [];
    // lines drawn on the map (borders, currents, routes, rivers) that area labels should not sit on
    this.lines = [];
    // forced: labels that collide with something placed earlier; overflow: nation names wider than their land
    // labels: every label's boxes (and line, for text on a path); furniture: legend, compass, title
    this.stats = {
      placed: 0,
      forced: 0,
      forcedLabels: [],
      // names that could only have been written over other text or a symbol: left out, and reported
      omitted: [],
      overflow: [],
      labels: [],
      furniture: [],
    };
  }

  inside(box) {
    const m = this.margin;
    return box.x0 >= m && box.y0 >= m && box.x1 <= this.width - m && box.y1 <= this.height - m;
  }

  /** `owner`: the place being named; a soft box that `holds` it (the lake a town stands in) is no obstacle. */
  isFree(box, owner) {
    return (
      this.inside(box) &&
      !this.hardHit(box) &&
      !this.boxes.some(other => overlaps(other, box) && !(owner && other.holds?.(owner)))
    );
  }

  /**
   * True when `box` comes within LABEL_GAP of text or a point symbol, or covers furniture: such a spot
   * is never taken.
   */
  hardHit(box) {
    return (
      this.underFurniture(box) ||
      this.boxes.some(
        other =>
          other.hard && overlaps(other.hard === 'symbol' ? other : grow(other, LABEL_GAP), box),
      )
    );
  }

  /** How many reserved boxes `box` overlaps (Infinity when it leaves the map, covers furniture, text or a symbol). */
  hits(box) {
    if (!this.inside(box) || this.hardHit(box)) return Infinity;
    return this.boxes.filter(other => overlaps(other, box)).length;
  }

  /**
   * How many names already placed sit in line with a name whose `boxes` are given, end to end within
   * IN_LINE_GAP: two level names on one baseline read as one ("The Marsh Captain Kidd's Anchorage").
   * Names are compared whole (a name on a path or a rotated one is many small boxes).
   */
  inLine(boxes) {
    const whole = bs => ({
      x0: Math.min(...bs.map(b => b.x0)),
      y0: Math.min(...bs.map(b => b.y0)),
      x1: Math.max(...bs.map(b => b.x1)),
      y1: Math.max(...bs.map(b => b.y1)),
    });
    const level = b => b.x1 - b.x0 > 2 * (b.y1 - b.y0);
    const box = whole(boxes);
    if (!level(box)) return 0;
    return this.stats.labels.filter(({ boxes: bs }) => {
      if (!bs?.length) return false;
      const o = whole(bs);
      if (!level(o) || overlaps(o, box)) return false;
      const shared = Math.min(o.y1, box.y1) - Math.max(o.y0, box.y0);
      const gap = Math.max(o.x0 - box.x1, box.x0 - o.x1);
      return shared >= 0.5 * Math.min(o.y1 - o.y0, box.y1 - box.y0) && gap < IN_LINE_GAP;
    }).length;
  }

  underFurniture(box) {
    return this.stats.furniture.some(f => overlaps(f.box, box));
  }

  /**
   * Reserves a box. `hard`: nothing may be written on it — `true` for text (kept LABEL_GAP away),
   * `'symbol'` for a point symbol (a name may come right up to it).
   */
  reserve(box, hard = false) {
    if (hard) box.hard = true;
    this.boxes.push(box);
    return box;
  }

  /** True when `box` touches text already placed (symbols do not count). */
  textHit(box) {
    return this.boxes.some(other => other.hard === true && overlaps(other, box));
  }

  /** A name that found no spot clear of text and symbols: not drawn, and reported by the QA. */
  omit(text, kind) {
    this.stats.omitted.push({ text, kind });
    return '';
  }

  /** Legend, compass and title: reserved like any box and remembered for the QA. */
  reserveFurniture(name, box) {
    this.stats.furniture.push({ name, box });
    return this.reserve(box);
  }

  /** Registers a drawn line (`kind`: border, current, route, river) for area labels to avoid. */
  addLine(points, kind) {
    if (points?.length >= 2) this.lines.push({ points, kind, bb: bounds(points) });
  }

  /** The registered lines (of the given kinds) that pass through `box`. */
  linesThrough(box, kinds) {
    return this.lines.filter(
      l =>
        (!kinds || kinds.includes(l.kind)) && overlaps(l.bb, box) && polylineHitsBox(l.points, box),
    );
  }

  /** Remembers what was written where, for the composition QA (render/qa.mjs). */
  note(text, kind, boxes, extra = {}) {
    this.stats.labels.push({ text, kind, boxes, ...extra });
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
  const d = gap * 0.75;
  const candidates = {
    right: [item.x + gap, item.y - height / 2, 'start'],
    left: [item.x - gap - width, item.y - height / 2, 'end'],
    above: [item.x - width / 2, item.y - gap - height, 'middle'],
    below: [item.x - width / 2, item.y + gap, 'middle'],
    aboveRight: [item.x + d, item.y - d - height, 'start'],
    belowRight: [item.x + d, item.y + d, 'start'],
    aboveLeft: [item.x - d - width, item.y - d - height, 'end'],
    belowLeft: [item.x - d - width, item.y + d, 'end'],
  };
  const sides = [item.side, ...Object.keys(candidates)].filter(
    (side, i, all) => candidates[side] && all.indexOf(side) === i,
  );
  const boxFor = side => {
    const [x0, y0, anchor] = candidates[side];
    return { box: { x0, y0, x1: x0 + width, y1: y0 + height }, anchor };
  };
  let pick = sides.map(boxFor).find(c => layout.isFree(c.box, item));
  // crowded: the name moves to free space nearby, tied to its place by a leader line
  if (!pick) pick = leaderSpot(layout, item, width, height);
  layout.count(!!pick, item.name);
  if (!pick) {
    // no free spot at all: the least crowded side that covers no text or symbol, else left out
    pick = sides.map(boxFor).find(c => layout.inside(c.box) && !layout.hardHit(c.box));
    if (!pick) return null;
  }
  layout.reserve(pick.box, true);
  layout.note(
    item.name,
    item.kind || 'point',
    [pick.box],
    pick.leader ? { leader: pick.leader } : {},
  );
  if (pick.leader) pick.leader.forEach(b => layout.reserve(b, true));

  const { box, anchor } = pick;
  const x = anchor === 'start' ? box.x0 : anchor === 'end' ? box.x1 : (box.x0 + box.x1) / 2;
  return { x, y: box.y0 + size * 0.95, anchor, leader: pick.leaderD };
}

/**
 * A free spot for a crowded name, further out, joined to its place by a thin curved ink line (a
 * callout, as on printed maps). Rings of 16 directions at growing distance; the line itself must not
 * cross text or another symbol. Returns the spot with the line's path and the small boxes it covers.
 */
function leaderSpot(layout, item, width, height) {
  const DIRS = 24;
  // right and left first (names read best beside their place), then the diagonals, then up/down
  const order = [...Array(DIRS).keys()].sort(
    (a, b) =>
      Math.abs(Math.sin((a / DIRS) * Math.PI * 2)) - Math.abs(Math.sin((b / DIRS) * Math.PI * 2)),
  );
  for (const r of [1.8, 2.5, 3.3, 4.3, 5.5, 7, 9])
    for (const o of order) {
      const t = (o / DIRS) * Math.PI * 2;
      const ux = Math.cos(t),
        uy = Math.sin(t);
      const end = [item.x + ux * r, item.y + uy * r];
      const anchor = ux > 0.3 ? 'start' : ux < -0.3 ? 'end' : 'middle';
      // a name set above or below its place slides along to stay on the map (a town on the edge)
      const m = layout.margin;
      const x0 =
        anchor === 'start'
          ? end[0] + 0.15
          : anchor === 'end'
            ? end[0] - 0.15 - width
            : Math.min(layout.width - m - width, Math.max(m, end[0] - width / 2));
      const y0 =
        Math.abs(uy) > 0.7 && anchor === 'middle'
          ? uy > 0
            ? end[1] + 0.1
            : end[1] - 0.1 - height
          : end[1] - height / 2;
      const box = { x0, y0, x1: x0 + width, y1: y0 + height };
      if (!layout.isFree(box)) continue;
      // the line: from just outside the symbol to the near edge of the name, bowed a little
      const start = [item.x + ux * 0.55, item.y + uy * 0.55];
      const tip = [
        anchor === 'start'
          ? box.x0 - 0.08
          : anchor === 'end'
            ? box.x1 + 0.08
            : Math.min(box.x1 - 0.2, Math.max(box.x0 + 0.2, end[0])),
        anchor === 'middle' ? (uy > 0 ? box.y0 - 0.05 : box.y1 + 0.05) : (box.y0 + box.y1) / 2,
      ];
      const mid = [(start[0] + tip[0]) / 2 - uy * 0.25, (start[1] + tip[1]) / 2 + ux * 0.25];
      const line = [start, mid, tip];
      const steps = resample(line, 0.3).slice(1, -1);
      const boxes = steps.map(([x, y]) => ({
        x0: x - 0.08,
        y0: y - 0.08,
        x1: x + 0.08,
        y1: y + 0.08,
      }));
      // the line may pass beside a symbol, never through text
      if (boxes.some(b => layout.textHit(b))) continue;
      return {
        box,
        anchor,
        leader: boxes,
        leaderD: `M${f2(start[0])},${f2(start[1])} Q${f2(mid[0])},${f2(mid[1])} ${f2(tip[0])},${f2(tip[1])}`,
      };
    }
  return null;
}

/** The leader line of a name set away from its place: a fine sepia ink curve. */
const leaderSvg = d =>
  d
    ? `<path d="${d}" fill="none" stroke="#3a2c1c" stroke-width="0.06" stroke-linecap="round"/>`
    : '';

export function placeCity(layout, city) {
  const size = city.capital ? 1.05 : 0.9;
  const width = Math.max(
      textWidth(city.name, size, 0, 0.56),
      city.sub ? textWidth(city.sub, 0.72, 0, 0.5) : 0,
    ),
    height = size * 1.15 + (city.sub ? 0.85 : 0);
  const spot = placeBeside(layout, city, { width, height, size });
  if (!spot) return citySymbol(city.x, city.y, city.capital) + layout.omit(city.name, 'city');
  const { x, y, anchor } = spot;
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
    `<g id="city-${esc(city.id || city.name)}">${leaderSvg(spot.leader)}${citySymbol(city.x, city.y, city.capital)}` +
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
  const spot = placeBeside(layout, landmark, { width, height, size, gap: 0.75 });
  if (!spot) return symbol + layout.omit(landmark.name, 'landmark');
  const { x, y, anchor } = spot;
  const style = {
    sans: true,
    italic: true,
    w: 600,
    fill: '#2a2118',
    halo: 'rgba(255,255,255,0.85)',
  };
  return `<g>${leaderSvg(spot.leader)}${symbol}<text x="${f2(x)}" y="${f2(y)}" text-anchor="${anchor}" ${textAttrs(size, style)}>${esc(landmark.name)}</text></g>`;
}

/** Named roads, sea lanes and river routes: small italic text along the route. */
export function routeLabel(placeOnPath, route, theme) {
  const sea = route.kind === 'sea';
  const style = sea
    ? { fill: theme.sea, halo: 'rgba(20,40,60,0.45)', italic: true, ls: 0.06 }
    : route.kind === 'river'
      ? { fill: '#1d4664', halo: 'rgba(255,255,255,0.75)', italic: true, ls: 0.04 }
      : { fill: '#4a3420', halo: 'rgba(255,255,255,0.75)', italic: true, ls: 0.04 };
  return placeOnPath(
    route.path,
    route.name,
    0.62,
    style,
    [
      [0.3, 0.7],
      [0.1, 0.5],
      [0.5, 0.9],
    ],
    'route',
  );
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
 * How far text on a path may bend before it reads as broken: the largest turn between two
 * neighbouring glyphs and the total turn under the whole name, in degrees. A short name gets less
 * total turn than a long one (see bendLimit): a gentle sweep reads, a hook under five letters does not.
 */
export const LABEL_BEND = { perGlyph: 10, total: 40, perChar: 3.5, base: 6 };

/** The bend allowed under one name: { perGlyph, total } in degrees. */
export function bendLimit(text) {
  const chars = [...String(text)].filter(ch => ch.trim()).length;
  return {
    perGlyph: LABEL_BEND.perGlyph,
    total: Math.min(LABEL_BEND.total, LABEL_BEND.base + LABEL_BEND.perChar * chars),
  };
}

/** Whether a bend is within the limit for a name. */
export const bendOk = (bend, text) => {
  const limit = bendLimit(text);
  return bend.perGlyph <= limit.perGlyph && bend.total <= limit.total;
};

/** Turning of a polyline sampled every `step` units: { perGlyph: max turn, total: sum of |turns| }. */
export function bendOf(line, step) {
  const pts = resample(line, step);
  if (dist(pts.at(-1), line.at(-1)) > step * 0.3) pts.push(line.at(-1));
  let perGlyph = 0,
    total = 0;
  for (let i = 2; i < pts.length; i++) {
    const a = Math.atan2(pts[i - 1][1] - pts[i - 2][1], pts[i - 1][0] - pts[i - 2][0]),
      b = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
    let turn = Math.abs(b - a);
    if (turn > Math.PI) turn = 2 * Math.PI - turn;
    perGlyph = Math.max(perGlyph, turn);
    total += turn;
  }
  return { perGlyph: (perGlyph * 180) / Math.PI, total: (total * 180) / Math.PI };
}

/**
 * The line a name is written on: the feature's own stretch, averaged over `radius` units. A meandering
 * river keeps its loops on the map, but its name follows the river's general course, the way a
 * cartographer letters it.
 */
export function smoothLabelLine(line, radius) {
  const step = 0.2,
    pts = resample(line, step);
  if (dist(pts.at(-1), line.at(-1)) > 0.05) pts.push(line.at(-1));
  // the window is measured along the line: a meander packs more line into the same distance, so the
  // window grows with the stretch's sinuosity (up to 4x) to average over the same ground
  const sinuosity = Math.min(4, Math.max(1, pathLength(pts) / (dist(pts[0], pts.at(-1)) || 1)));
  const k = Math.max(1, Math.round((radius * sinuosity) / step)),
    sigma = k / 2,
    reach = Math.ceil(sigma * 3),
    n = pts.length;
  // beyond its ends the line is mirrored through the end point, so the ends stay on the feature and
  // are smoothed as much as the middle
  const at = j =>
    j < 0
      ? [2 * pts[0][0] - pts[Math.min(n - 1, -j)][0], 2 * pts[0][1] - pts[Math.min(n - 1, -j)][1]]
      : j >= n
        ? [
            2 * pts[n - 1][0] - pts[Math.max(0, 2 * n - 2 - j)][0],
            2 * pts[n - 1][1] - pts[Math.max(0, 2 * n - 2 - j)][1],
          ]
        : pts[j];
  return pts.map((_, i) => {
    let sx = 0,
      sy = 0,
      sw = 0;
    for (let j = i - reach; j <= i + reach; j++) {
      const wgt = Math.exp(-((j - i) ** 2) / (2 * sigma * sigma)),
        p = at(j);
      sx += p[0] * wgt;
      sy += p[1] * wgt;
      sw += wgt;
    }
    return [sx / sw, sy / sw];
  });
}

/**
 * Text should never be upside down: left to right, or bottom to top when the line is close to
 * vertical (rotated text on a map reads upwards).
 */
export function upright(line) {
  const dx = line.at(-1)[0] - line[0][0],
    dy = line.at(-1)[1] - line[0][1];
  const flip = Math.abs(dx) < Math.abs(dy) * 0.3 ? dy > 0 : dx < 0;
  return flip ? [...line].reverse() : line;
}

/**
 * Creates a path-label placer. The placer scans windows of the path (preferred ones first, then sliding
 * windows of several lengths). Each window is smoothed (see smoothLabelLine) and turned upright; a window
 * whose smoothed line still bends more than bendLimit allows is not used for curved text. Among the
 * rest, flatter ones first, it keeps the one whose 10 sample boxes hit the fewest reserved boxes, trying the line slightly above and
 * below the feature as well. When no window is smooth enough (a tight meander), the name is set straight,
 * parallel to the stretch, beside the feature. Every label's line, bend and boxes go to layout.stats.labels
 * so the composition can be measured (render/qa.mjs).
 *
 * Curved text is emitted in a x10 coordinate space inside scale(0.1): resvg mis-spaces glyphs on a
 * textPath when font sizes are tiny user units (~1), which map units are.
 */
export function pathLabeler(layout, defs) {
  let nextId = 0;
  return (path, text, fullSize, style, preferredWindows, kind = 'line') => {
    // the full size first; a smaller one when the name finds no free stretch at full size
    let best = null,
      size = fullSize;
    const worse = (a, b) => a.hard > b.hard || (a.hard === b.hard && a.hits > b.hits);
    for (const scale of [1, 0.85, 0.72, 0.62]) {
      const found = placeAlong(layout, path, text, fullSize * scale, style, preferredWindows);
      if (!best || worse(best, found)) [best, size] = [found, fullSize * scale];
      if (!found.hits) break;
    }
    // a name that could only be written over other text or a symbol is left out
    // no stretch along the line is clear of other text: written level, beside the line, at the
    // nearest free spot; left out only when there is none
    if (best.hard) {
      const level = levelBeside(layout, path, text, fullSize, style);
      if (!level) return layout.omit(text, kind);
      [best, size] = [level, level.size];
    }
    best.boxes.forEach(b => layout.reserve(b, true));
    layout.count(best.hits === 0, text);
    layout.stats.labels.push({
      text,
      kind,
      line: best.line,
      bend: best.bend,
      boxes: best.boxes,
      straight: !!best.straight,
    });

    const id = `p${nextId++}`;
    const curve = best.line.map(p => [p[0] * 10, p[1] * 10]);
    defs.push(`<path id="${id}" d="${smoothPathD(curve)}"/>`);
    return `<g transform="scale(0.1)"><text ${textAttrs(size, { ...style, k: 10 })}><textPath href="#${id}" startOffset="50%" text-anchor="middle"><tspan dy="${f2(-size * 2.5)}">${esc(text)}</tspan></textPath></text></g>`;
  };
}

/**
 * A level (horizontal) spot for a line's name next to the line, at full size or smaller: sample
 * points along the line, nudged up to a few units away, first free one wins.
 */
function levelBeside(layout, path, text, fullSize, style) {
  const pts = resample(path, 1);
  const mid = (pts.length - 1) / 2;
  pts.sort((a, b) => Math.abs(pts.indexOf(a) - mid) - Math.abs(pts.indexOf(b) - mid));
  for (const scale of [1, 0.85, 0.72])
    for (const r of [0, 1, 1.8, 2.8, 4])
      for (const p of pts)
        for (let k = 0; k < (r ? 8 : 1); k++) {
          const size = fullSize * scale,
            width = textWidth(text, size, style.ls || 0, 0.6);
          const t = (k / 8) * Math.PI * 2;
          const cx = p[0] + Math.cos(t) * r,
            cy = p[1] + Math.sin(t) * r * 0.7;
          const box = {
            x0: cx - width / 2,
            y0: cy - size * 0.9,
            x1: cx + width / 2,
            y1: cy + size * 0.3,
          };
          if (!layout.isFree(box)) continue;
          return {
            size,
            line: [
              [cx - width * 0.52, cy + size * 0.2],
              [cx + width * 0.52, cy + size * 0.2],
            ],
            bend: { perGlyph: 0, total: 0 },
            boxes: [box],
            hits: 0,
            hard: 0,
            straight: true,
          };
        }
  return null;
}

/**
 * The best stretch of `path` for `text` at one size: { line, bend, boxes, hits, straight }. Nothing
 * is reserved; see pathLabeler.
 */
function placeAlong(layout, path, text, size, style, preferredWindows) {
  let pts = resample(path, 0.2);
  if (dist(pts.at(-1), path.at(-1)) > 0.05) pts.push(path.at(-1).slice());
  const width = textWidth(text, size, style.ls || 0, 0.6),
    glyph = width / Math.max(1, [...text].length);
  // A feature shorter than its name would clip the text at the path's end: extend it straight
  // out at both ends so the whole name fits (with room for the smoothing to shorten it).
  if (pathLength(pts) < width * 1.3) pts = extendEnds(pts, (width * 1.3 - pathLength(pts)) / 2);
  const total = pathLength(pts);

  const windows = [...preferredWindows];
  for (const span of [0.9, 0.7, 0.55, 0.45, 0.35, 0.25, 0.18])
    for (let a = 0; a + span <= 1.001; a += 0.05)
      windows.push([+a.toFixed(2), +(a + span).toFixed(2)]);

  const radius = Math.max(size * 1.8, width * 0.22);
  const candidates = [],
    seen = new Set();
  for (const win of windows) {
    if (total * (win[1] - win[0]) < width * 1.08) continue;
    const smoothed = smoothLabelLine(subPath(pts, win[0], win[1]), radius),
      length = pathLength(smoothed);
    if (length < width * 1.02) continue;
    // the stretch under the text: the middle of the smoothed window, a little longer than the name
    const keep = Math.min(1, (width * 1.1) / length);
    const line = upright(subPath(smoothed, 0.5 - keep / 2, 0.5 + keep / 2));
    const key =
      line[0].map(v => Math.round(v * 2)).join() +
      line
        .at(-1)
        .map(v => Math.round(v * 2))
        .join();
    if (seen.has(key)) continue;
    seen.add(key);
    const bend = bendOf(line, glyph);
    candidates.push({
      line,
      bend,
      smooth: bendOk(bend, text),
    });
  }
  // straight fallbacks: the chord of each window, so a tight meander is named beside it
  const straight = candidates.map(c => {
    const mid = pointAlong(c.line, 0.5).p,
      a = c.line[0],
      b = c.line.at(-1),
      len = dist(a, b) || 1,
      ux = (b[0] - a[0]) / len,
      uy = (b[1] - a[1]) / len,
      half = (width * 1.04) / 2;
    return {
      line: [
        [mid[0] - ux * half, mid[1] - uy * half],
        [mid[0] + ux * half, mid[1] + uy * half],
      ],
      bend: { perGlyph: 0, total: 0 },
      smooth: true,
      straight: true,
    };
  });

  const tryLine = (c, offset) => {
    // offset perpendicular to the line's general direction (up on a horizontal line)
    const a = c.line[0],
      b = c.line.at(-1),
      len = dist(a, b) || 1,
      nx = (b[1] - a[1]) / len,
      ny = -(b[0] - a[0]) / len;
    const line = c.line.map(p => [p[0] + nx * offset, p[1] + ny * offset]);
    // ten squares along the name, centred on the glyphs (which sit above the line on its upper side)
    const boxes = [],
      half = Math.max(width / 18, size * 0.5) + 0.15;
    for (let i = 0; i <= 9; i++) {
      const { p: q, angle } = pointAlong(line, 0.03 + (i / 9) * 0.94),
        t = (angle * Math.PI) / 180,
        up = [Math.sin(t), -Math.cos(t)];
      const cx = q[0] + up[0] * size * 0.55,
        cy = q[1] + up[1] * size * 0.55;
      boxes.push({ x0: cx - half, y0: cy - half, x1: cx + half, y1: cy + half });
    }
    return {
      ...c,
      line,
      boxes,
      hits: boxes.filter(bx => !layout.isFree(bx)).length,
      hard: boxes.filter(bx => !layout.inside(bx) || layout.hardHit(bx)).length,
    };
  };

  let best = null;
  const consider = c => {
    if (!best || c.hard < best.hard || (c.hard === best.hard && c.hits < best.hits)) best = c;
    return c.hits === 0;
  };
  // flatter stretches first (in steps of 8 degrees, so the preferred windows keep their order among
  // equally calm ones): a name reads best on a near-straight sweep
  const smooth = candidates
    .filter(c => c.smooth)
    .map((c, i) => ({ c, i, k: Math.floor(c.bend.total / 8) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map(x => x.c);
  search: {
    for (const offset of [
      0,
      size * 1.4,
      -size * 1.6,
      size * 2.6,
      -size * 3,
      size * 3.8,
      -size * 4.2,
      size * 5.2,
      -size * 5.6,
      size * 6.8,
      -size * 7.2,
    ])
      for (const c of smooth) if (consider(tryLine(c, offset))) break search;
    for (const offset of [
      size * 1.2,
      -size * 1.4,
      size * 2.4,
      -size * 2.8,
      size * 4,
      -size * 4.4,
      size * 6,
      -size * 6.4,
    ])
      for (const c of straight) if (consider(tryLine(c, offset))) break search;
  }
  if (!best) {
    // nothing fits at all (a very short feature): the least bent window, as it is
    const c = candidates.sort((x, y) => x.bend.total - y.bend.total)[0] ?? {
      line: upright(pts),
      bend: bendOf(pts, glyph),
    };
    best = tryLine(c, 0);
  }
  return best;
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
    size = Math.max(0.7, Math.min(1.3, ((length * 0.8) / (range.name.length * (0.6 + ls))) * 0.8));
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
    'range',
  );
}

/** River names: follow the middle stretch of the river where possible. */
export function riverLabel(placeOnPath, river, theme) {
  const halfLength = pathLength(river.path) * 0.5,
    size = Math.max(0.55, Math.min(0.85, halfLength / (river.name.length * 0.52)));
  const style = { fill: theme.river, halo: 'rgba(255,255,255,0.7)', italic: true, ls: 0.04 };
  return placeOnPath(
    river.path,
    river.name,
    size,
    style,
    [
      [0.25, 0.75],
      [0.05, 0.5],
      [0.5, 0.95],
      [0.35, 0.85],
      [0.1, 0.6],
    ],
    'river',
  );
}

/** Currents and trenches are named along their line, in the sea-label colour. */
export function seaLineLabel(placeOnPath, feature, theme) {
  const style = { fill: theme.sea, halo: 'rgba(11,30,46,0.45)', italic: true, ls: 0.08 };
  return placeOnPath(
    feature.path,
    feature.name,
    0.72,
    style,
    [
      [0.2, 0.8],
      [0.05, 0.6],
      [0.4, 0.95],
    ],
    'sea-line',
  );
}

// ---- point labels: lakes, seas, regions -----------------------------------------------------------

export function lakeLabel(layout, lake, theme, options = {}) {
  // a large lake has a larger name: 0.7 for a pond, up to 1.1 for a lake 15 units long
  const full =
    options.size ??
    Math.min(1.1, Math.max(0.7, 0.6 + 0.06 * Math.max(lake.rx ?? 1, lake.ry ?? 0.6)));
  // smaller where the full size finds no room, down to a pond's
  const sizes = [...new Set([full, (full + 0.7) / 2, 0.7].filter(v => v <= full))];
  for (const [i, size] of sizes.entries()) {
    const svg = lakeLabelSized(layout, lake, theme, options, size, i === sizes.length - 1);
    if (svg !== null) return svg;
  }
  return '';
}

function lakeLabelSized(
  layout,
  lake,
  theme,
  { kind = 'lake', fill = theme.river, halo = 'rgba(255,255,255,0.7)' },
  size,
  last,
) {
  const width = textWidth(lake.name, size, 0, 0.5) * 1.08, // italic runs a little wider than measured
    rx = lake.rx ?? 1,
    ry = lake.ry ?? 0.6,
    below = lake.y + ry + 0.4 + size,
    above = lake.y - ry - 0.2 - 0.3 * size;
  // [anchor, text x, baseline y, box left]
  const options = [
    ['start', lake.x + rx + 0.3, lake.y + 0.25, lake.x + rx + 0.3],
    ['end', lake.x - rx - 0.3, lake.y + 0.25, lake.x - rx - 0.3 - width],
    ['middle', lake.x, below, lake.x - width / 2],
    ['middle', lake.x, above, lake.x - width / 2],
    // the corners, for a crowded spot (a hill under a fort, a shoal among names)
    ['start', lake.x + rx * 0.7, above, lake.x + rx * 0.7],
    ['end', lake.x - rx * 0.7, above, lake.x - rx * 0.7 - width],
    ['start', lake.x + rx * 0.7, below, lake.x + rx * 0.7],
    ['end', lake.x - rx * 0.7, below, lake.x - rx * 0.7 - width],
  ];
  const boxOf = o => ({ x0: o[3], y0: o[2] - size, x1: o[3] + width, y1: o[2] + 0.43 * size });
  const free = options.find(o => layout.isFree(boxOf(o)));
  // a smaller size gets its turn before a spot over other boxes is taken
  if (!free && !last) return null;
  const usable = free ?? options.find(o => layout.inside(boxOf(o)) && !layout.hardHit(boxOf(o)));
  if (!usable) return layout.omit(lake.name, kind);
  layout.count(!!free, lake.name);
  const [anchor, x, y] = usable;
  layout.reserve(boxOf(usable), true);
  layout.note(lake.name, kind, [boxOf(usable)]);
  return `<text x="${f2(x)}" y="${f2(y)}" text-anchor="${anchor}" ${textAttrs(size, { fill, halo, italic: true })}>${esc(lake.name)}</text>`;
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
  [-8, 0],
  [8, 0],
  [-8, -6],
  [8, -6],
  [-8, 6],
  [8, 6],
  [0, -9],
  [0, 9],
];

/** Lines an area label (sea, region, nation) should not be crossed by. */
const AREA_LINES = ['border', 'current', 'route'];
/** At sea only currents and sea lanes show: borders are clipped to the land. */
const SEA_LINES = ['current', 'route'];

/**
 * The boxes covered by a straight label of length `width` and height `height` centred on `at` and
 * rotated by `degrees`: one box when it is (nearly) horizontal or vertical, otherwise a row of small
 * boxes along the slanted baseline, so a diagonal name does not claim its whole bounding box.
 */
export function labelBoxes(at, width, height, degrees = 0) {
  const a = (((degrees % 180) + 180) % 180) * (Math.PI / 180);
  if (Math.abs(Math.sin(a)) < 0.1) return [boxAround(at, width, height)];
  if (Math.abs(Math.cos(a)) < 0.1) return [boxAround(at, height, width)];
  const n = Math.max(2, Math.ceil(width / height)),
    step = width / n,
    side = Math.max(step, height) * 1.05;
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) * step - width / 2;
    return boxAround([at[0] + Math.cos(a) * t, at[1] + Math.sin(a) * t], side, side);
  });
}

/**
 * Picks the best of `nudges` around `origin` for an area label (`boxesAt(at)` gives its boxes): the
 * first one that is valid, free and crossed by no line; otherwise the one with the fewest collisions
 * and crossing lines. A spot under the legend, compass or title, or off the map, is never taken.
 * @returns {{ at: Point, boxes: object[], clean: boolean } | null}
 */
function bestNudge(
  layout,
  origin,
  nudges,
  boxesAt,
  { valid = () => true, lines = AREA_LINES, penalty = () => 0 } = {},
) {
  let best = null;
  for (const [i, [dx, dy]] of nudges.entries()) {
    const at = [origin[0] + dx, origin[1] + dy],
      boxes = boxesAt(at);
    if (!valid(at, boxes)) continue;
    const hits = boxes.reduce((sum, b) => sum + layout.hits(b), 0);
    if (hits === Infinity) continue;
    const crossed = new Set(boxes.flatMap(b => layout.linesThrough(b, lines))).size,
      cost = penalty(at, boxes) + 8 * layout.inLine(boxes);
    if (!hits && !crossed && !cost) return { at, boxes, clean: true };
    const score = hits * 20 + crossed * 3 + cost + i * 0.01;
    if (!best || score < best.score) best = { at, boxes, clean: !hits, score };
  }
  return best;
}

/** A wider ring of nudges, for when none of the near ones is usable. */
const ring = (rx, ry) => {
  const out = [];
  for (let r = 1; r <= 4; r++)
    for (let a = 0; a < 16; a++) {
      const t = (a / 16) * 2 * Math.PI;
      out.push([+(Math.cos(t) * rx * r).toFixed(2), +(Math.sin(t) * ry * r).toFixed(2)]);
    }
  return out;
};
const SEA_RING = ring(3.5, 2.5);
const REGION_RING = ring(2.2, 1.5);

/**
 * Sea names stay at sea and in the open: the requested point, or the nearest nudge that is off land,
 * free and not crossed by a current, route or border. A sea name is never left under the legend,
 * compass or title.
 */
/** Points every unit or so along the edges of a box. */
function edgePoints(b) {
  const nx = Math.max(1, Math.ceil(b.x1 - b.x0)),
    ny = Math.max(1, Math.ceil(b.y1 - b.y0));
  const pts = [];
  for (let i = 0; i <= nx; i++) {
    const x = b.x0 + ((b.x1 - b.x0) * i) / nx;
    pts.push([x, b.y0], [x, b.y1]);
  }
  for (let j = 1; j < ny; j++) {
    const y = b.y0 + ((b.y1 - b.y0) * j) / ny;
    pts.push([b.x0, y], [b.x1, y]);
  }
  return pts;
}

export function seaLabel(layout, sea, theme, landTest) {
  const [size0, ls0] = SEA_TYPE[sea.size] || SEA_TYPE.medium;
  // off land: the centre and every point along the boxes' edges are at sea (a sea name with a letter
  // on the coast reads as a name of the land)
  const valid = (q, boxes) =>
    !landTest.inLand(q) && !boxes.some(b => edgePoints(b).some(p => landTest.inLand(p)));
  const nudges = [...SEA_NUDGES, ...SEA_RING];
  // the wide spacing first; tighter, then a little smaller, when the wide name only fits over a line
  // or another name (a narrow anchorage, a strait)
  let pick = null,
    reach = Infinity;
  for (const [size, ls] of [
    [size0, ls0],
    [size0, ls0 * 0.4],
    [size0 * 0.85, ls0 * 0.3],
  ]) {
    const width = textWidth(sea.name, size, ls, 0.5);
    const boxesAt = at => labelBoxes(at, width, size * 0.8, sea.rotation || 0);
    let found = bestNudge(layout, [sea.x, sea.y], nudges, boxesAt, { valid, lines: SEA_LINES });
    if (found) found.atSea = true;
    else found = bestNudge(layout, [sea.x, sea.y], nudges, boxesAt, { lines: SEA_LINES });
    if (!found) continue;
    Object.assign(found, { size, ls, score: found.score ?? 0 });
    // a smaller name only helps where it stands: it may not wander farther off than the full one
    const off = Math.hypot(found.at[0] - sea.x, found.at[1] - sea.y);
    if (pick && off > reach) continue;
    // a spot fully at sea beats one touching the coast; then the cheaper spot, by a clear margin
    const better =
      !pick ||
      (found.atSea && !pick.atSea) ||
      (found.atSea === pick.atSea && found.score < pick.score - 0.5);
    if (better) pick = found;
    if (reach === Infinity) reach = off + 1;
    if (pick.atSea && !pick.score) break;
  }
  if (!pick) return layout.omit(sea.name, 'sea');
  layout.count(!!pick.clean, sea.name);
  const { at, boxes, size, ls } = pick;
  boxes.forEach(b => layout.reserve(b, true));
  layout.note(sea.name, 'sea', boxes);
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
  [-3, 2],
  [3, -2],
  [0, -4.5],
  [0, 4.5],
  [-7, 0],
  [7, 0],
];

/** How far (map units) a level name may sit from its point, at least, and as a share of its area's long axis. */
const REGION_REACH = 4;
const REGION_REACH_SHARE = 0.7;
/**
 * A name clear of other text, borders, routes and currents, crossed by at most two rivers, is good
 * enough to keep at its size (a river costs 1, any other line 3).
 */
const REGION_FAIR = 2.5;

/**
 * The baseline of a name set on a gentle arc: a parabola through `at`, `width` long, rotated by
 * `degrees`, its middle `sag` units above its ends (the arch of an area name on an old map).
 * `over` lengthens the line past the text so a textPath has room for every letter.
 */
export function arcLine(at, width, degrees, sag, over = 1) {
  const a = (degrees * Math.PI) / 180,
    half = width / 2;
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const u = (i / 16 - 0.5) * width * over,
      v = sag * ((u / half) ** 2 - 0.5);
    pts.push([
      at[0] + u * Math.cos(a) - v * Math.sin(a),
      at[1] + u * Math.sin(a) + v * Math.cos(a),
    ]);
  }
  return pts;
}

/** The boxes covered by a name of `width` × `height` set on arcLine(at, width, degrees, sag). */
export function arcBoxes(at, width, height, degrees, sag) {
  if (!sag) return labelBoxes(at, width, height, degrees);
  const n = Math.max(2, Math.ceil(width / height)),
    step = width / n,
    a = (degrees * Math.PI) / 180,
    half = width / 2,
    level = Math.abs(Math.sin(a)) < 0.1;
  return Array.from({ length: n }, (_, i) => {
    const u = (i + 0.5) * step - half,
      v = sag * ((u / half) ** 2 - 0.5),
      slope = Math.abs((2 * sag * u) / half ** 2);
    const p = [
      at[0] + u * Math.cos(a) - v * Math.sin(a),
      at[1] + u * Math.sin(a) + v * Math.cos(a),
    ];
    if (level) return boxAround(p, step * 1.02, height + slope * step);
    const side = Math.max(step, height) * 1.05;
    return boxAround(p, side, side);
  });
}

/** The way a region's name lies: the world's rotation, else along a long area that lies near level. */
function regionAngle(region, area) {
  if (region.rotation) return region.rotation;
  if (!area || area.minor <= 0 || area.major / area.minor < 1.8) return 0;
  const a = ((((area.angle + 90) % 180) + 180) % 180) - 90;
  return Math.abs(a) <= 30 ? Math.round(Math.max(-22, Math.min(22, a))) : 0;
}

/**
 * Region names, set as large as the area they name (render/areas.mjs regionType): a large area in
 * wide spaced capitals on a gentle arc, a medium one in spaced capitals, a small one in a plain
 * italic name. The name stays in its own area, near its point, clear of borders, routes, currents
 * and named rivers; when it finds no clean spot it is tried tighter and smaller.
 * `penalty(at, boxes)` adds a cost to a spot (the composer uses it to keep a name like "... Forest"
 * over forest); `area` is the region's area (regionAreas); `defs` takes the arc paths; `maxSize`
 * caps the name below the nations' names on a political map.
 */
export function regionLabel(layout, region, theme, { penalty, area, defs, maxSize } = {}) {
  const type = area
    ? regionType(area, region.name, { maxSize })
    : { tier: 'medium', size: 1.0, ls: 0.25, caps: true, arc: false };
  const angle = regionAngle(region, area);
  const arcs = !!defs && type.arc && Math.abs(angle) <= 30;
  const smallType = { size: 0.8, ls: 0.04, caps: false, sag: 0 };
  const capsTries = [];
  for (const scale of [1, 0.85, 0.72, 0.6]) {
    const size = type.size * scale;
    if (scale < 1 && size < 0.9) break;
    const sag = arcs && size >= 1.2 ? 0.05 : 0;
    capsTries.push(
      { size, ls: type.ls, caps: true, sag },
      { size, ls: type.ls * 0.4, caps: true, sag },
    );
  }
  const tries = type.caps
    ? [...capsTries, smallType]
    : [
        { size: type.size, ls: type.ls, caps: false, sag: 0 },
        { size: 0.72, ls: 0.02, caps: false, sag: 0 },
      ];
  const origin = [region.x, region.y];
  const reach = Math.max(REGION_REACH, (area?.major ?? 0) * REGION_REACH_SHARE);
  // an area the map knows (not one guessed from the land between names) offers spots all over it,
  // nearest its point first
  const overArea = (area && area.source !== 'shared' ? area.cells : [])
    .filter(([x, y]) => Math.round(x) % 2 === 0 && Math.round(y) % 2 === 0)
    .map(([x, y]) => [x - origin[0], y - origin[1]])
    .sort((p, q) => Math.hypot(...p) - Math.hypot(...q))
    .slice(0, 400);
  const nudges = [...REGION_NUDGES, ...overArea, ...REGION_RING];
  // a name is read as the name of the land it is written on: points of it outside its own area cost
  const outside = boxes =>
    area?.cells.length
      ? boxes
          .flatMap(b =>
            boxes.length > 1
              ? [[(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]]
              : [0.1, 0.3, 0.5, 0.7, 0.9].map(f => [b.x0 + (b.x1 - b.x0) * f, (b.y0 + b.y1) / 2]),
          )
          .filter(p => !area.has(p)).length * 3
      : 0;
  let pick = null;
  for (const t of tries) {
    const text = t.caps ? region.name.toUpperCase() : region.name;
    const width = textWidth(text, t.size, t.ls, t.caps ? CAPS_WIDTH : 0.56);
    const sag = t.sag * width;
    const boxesAt = at => arcBoxes(at, width, t.size * (t.caps ? 0.9 : 1.1), angle, sag);
    const found = bestNudge(layout, origin, nudges, boxesAt, {
      lines: AREA_LINES,
      valid: at =>
        Math.hypot(at[0] - origin[0], at[1] - origin[1]) <= reach ||
        (overArea.length > 0 && area.has(at)),
      penalty: (at, boxes) =>
        (penalty?.(at, boxes) ?? 0) +
        outside(boxes) +
        new Set(boxes.flatMap(b => layout.linesThrough(b, ['river']))).size,
    });
    if (!found) continue;
    Object.assign(found, { ...t, text, width, sag, score: found.score ?? 0 });
    // the largest name clear of other text wins, even across a river or two (a forest has rivers)
    if (found.clean && found.score <= REGION_FAIR) {
      pick = found;
      break;
    }
    if (!pick || found.score < pick.score) pick = found;
  }
  if (!pick) return layout.omit(region.name, 'region');
  const { size, ls, at, boxes, caps, text, width, sag } = pick;
  layout.count(!!pick.clean, region.name);
  boxes.forEach(b => layout.reserve(b, true));
  layout.note(region.name, 'region', boxes, { at, rotation: angle, tier: type.tier });
  const style = {
    fill: theme.relief,
    halo: theme.reliefHalo,
    italic: !caps,
    ls,
    haloWidth: caps ? 0.3 : 0.28,
  };
  if (sag) {
    const id = `region${defs.length}`;
    const line = arcLine(at, width, angle, sag, 1.3).map(p => [p[0] * 10, p[1] * 10]);
    defs.push(`<path id="${id}" d="${smoothPathD(line)}"/>`);
    return `<g transform="scale(0.1)"><text ${textAttrs(size, { ...style, k: 10 })}><textPath href="#${id}" startOffset="50%" text-anchor="middle"><tspan dy="${f2(size * 3.4)}">${esc(text)}</tspan></textPath></text></g>`;
  }
  const rotate = angle ? ` transform="rotate(${angle} ${f2(at[0])} ${f2(at[1])})"` : '';
  return `<text x="${f2(at[0])}" y="${f2(at[1])}" text-anchor="middle" dominant-baseline="middle"${rotate} ${textAttrs(size, style)}>${esc(text)}</text>`;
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

  const fit = (p, shrink = 1) => {
    const available = horizontalRun(p, inside, 70, 0.4).width * shrink;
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
      // a border, route or current through the name reads as a crossed-out word
      const crossed = layout.linesThrough(f.box, AREA_LINES).length > 0;
      const score = f.size * (f.fits ? 1 : 0.55) * (crossed ? 0.5 : 1) + c.clearance * 0.02;
      if (!best || score > best.score) best = { ...f, score };
    }
    // crowded: smaller names, every candidate point
    for (const shrink of [0.8, 0.65, 0.5]) {
      if (best) break;
      for (const c of candidates.slice(0, 900)) {
        const f = fit(c.p, shrink);
        if (!layout.isFree(f.box)) continue;
        const crossed = layout.linesThrough(f.box, AREA_LINES).length > 0;
        const score = f.size * (crossed ? 0.5 : 1) + c.clearance * 0.02;
        if (!best || score > best.score) best = { ...f, score, fits: true };
      }
    }
    chosen = best || (candidates[0] && fit(candidates[0].p));
  }
  if (!chosen) return '';
  // never over other text or a symbol: a requested spot that collides, or a fallback, is given up
  if (!layout.inside(chosen.box) || layout.hardHit(chosen.box))
    return layout.omit(nation.name, 'nation');
  layout.count(chosen.score !== undefined || !!nation.labelAt, nation.name); // fallback = collision
  if (!chosen.fits) layout.stats.overflow.push(nation.name);
  layout.reserve(chosen.box, true);
  layout.note(nation.name, 'nation', [chosen.box]);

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
