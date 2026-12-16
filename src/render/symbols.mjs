// Map symbols: the hand-drawn mountains and trees of a fantasy map.
//
// A fantasy map carries information in its symbols: a reader must see where a range runs, how high it
// is, and where a forest is, and what kind. Painted relief alone loses that (small ranges dissolve,
// crests turn to smudges, forests to green haze), so the symbols are drawn as data, like the coast:
//
//   - in the sketch, in colour (lit west face, shaded east face, snow on high peaks, tree crowns);
//   - in the guide, as ink lines, so ControlNet keeps every symbol where it was drawn and the painter
//     only restyles it.
//
// Mountains are seen obliquely (the convention of illustrated maps): each peak is a silhouette with a
// ridge line splitting a lit and a shaded face, hachures on the shaded side and an ink outline. Old,
// worn ranges and `hills[]` become low rounded hills. Trees are small icons: broad crowns for temperate
// and tropical forest (dense, overlapping, darker in the tropics), narrow conifers for the taiga, a few
// crowns for wetlands. Everything is drawn back to front, so nearer symbols overlap farther ones.
import { normalize, seedOf, BIOMES, frameOf } from '../core/schema.mjs';
import {
  rng,
  resample,
  pointInPoly,
  bounds,
  smoothPathD,
  polyD,
  polyArea,
} from '../core/geometry.mjs';

const f = v => +v.toFixed(2);

/** Glyph kinds for each forest biome: icon, spacing (map units), size, share of spots filled. */
export const TREE_STYLE = {
  tropical_forest: { icon: 'broadleaf', spacing: 0.72, size: 0.52, cover: 0.97, tone: 0.82 },
  temperate_forest: {
    icon: 'broadleaf',
    spacing: 0.72,
    size: 0.46,
    cover: 0.85,
    tone: 0.95,
    mixed: 0.15,
  },
  boreal_forest: {
    icon: 'conifer',
    spacing: 0.62,
    size: 0.42,
    cover: 0.85,
    tone: 0.72,
    mixed: 0.1,
  },
  wetland: { icon: 'broadleaf', spacing: 1.1, size: 0.3, cover: 0.35, tone: 0.8 },
};

/** Scales a #rrggbb colour's brightness by k. */
export const shade = (hex, k) =>
  '#' +
  [1, 3, 5]
    .map(i =>
      Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

/** Mixes a colour towards an earthy olive-grey: drawn map greens are muted, not leaf-bright. */
export const muted = (hex, t = 0.35) =>
  '#' +
  [1, 3, 5]
    .map((i, k) =>
      Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + [0x6e, 0x6a, 0x4c][k] * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

/** A spatial hash of points (rivers, lakes) to keep symbols off the water quickly. */
function waterIndex(w, cell = 1, keep = () => true) {
  const grid = new Map();
  const add = p => {
    const key = `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(p);
  };
  for (const r of w.rivers) if (r.path?.length >= 2 && keep(r)) resample(r.path, 0.25).forEach(add);
  return {
    near([x, y], d) {
      const cx = Math.floor(x / cell),
        cy = Math.floor(y / cell);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const q of grid.get(`${cx + i},${cy + j}`) ?? [])
            if (Math.hypot(q[0] - x, q[1] - y) < d) return true;
      for (const l of w.lakes)
        if (((x - l.x) / ((l.rx ?? 1) + d)) ** 2 + ((y - l.y) / ((l.ry ?? 0.6) + d)) ** 2 < 1)
          return true;
      return false;
    },
  };
}

/** True when a point is on land (the world's land polygons and legacy island discs). */
function landTester(w) {
  const polys = w.land.map(l => l.polygon).filter(p => Array.isArray(p) && p.length >= 3);
  return ([x, y]) =>
    polys.some(p => pointInPoly([x, y], p)) ||
    w.islands.some(i => Math.hypot(x - i.x, y - i.y) < (i.r ?? 0.5));
}

/**
 * Symbols on small islands are scaled to fit them: a symbol never outgrows the island it stands on,
 * and one that would have to shrink below `min` is left out. `size(g)` reads a glyph's height and
 * `set(g, v)` writes it. Large landmasses are left alone.
 */
function fitIslands(glyphs, w, { size, set, share, min }) {
  const small = [
    ...w.land
      .filter(l => Array.isArray(l.polygon) && l.polygon.length >= 3)
      .map(l => ({ inside: p => pointInPoly(p, l.polygon), area: Math.abs(polyArea(l.polygon)) })),
    ...w.islands.map(i => ({
      inside: p => Math.hypot(p[0] - i.x, p[1] - i.y) < (i.r ?? 0.5),
      area: Math.PI * (i.r ?? 0.5) ** 2,
    })),
  ].filter(l => l.area < 40);
  if (!small.length) return glyphs;
  return glyphs.filter(g => {
    const isle = small.find(l => l.inside([g.x, g.y]));
    if (!isle) return true;
    // a volcano is never dropped: on a small island the island is the volcano, drawn small
    const fit = Math.max(Math.sqrt(isle.area) * share, g.kind === 'volcano' ? 0.45 : 0);
    if (fit < min) return false;
    if (size(g) > fit) set(g, fit);
    return true;
  });
}

/** A mountain glyph's foot (base corners and centre) must be on land, or the symbol bites the coast. */
const footOnLand = (g, onLand) => {
  const b = g.h * (g.worn ? 0.95 : 0.95);
  return onLand([g.x, g.y]) && onLand([g.x - b * 0.8, g.y]) && onLand([g.x + b * 0.8, g.y]);
};

/**
 * Mountain and hill glyphs along every range: peaks in 1-3 staggered rows by the range's width,
 * tallest along the crest; old ranges and hills[] as rounded hills; volcanoes as cones.
 * @returns {{ kind: 'peak'|'hill'|'volcano', x: number, y: number, h: number, snow: boolean, seed: number }[]}
 */
export function mountainGlyphs(world) {
  const w = normalize(world);
  const random = rng(seedOf(w) + 4242);
  const onLand = landTester(w);
  const glyphs = [];
  for (const range of w.mountains) {
    if (!Array.isArray(range.path) || range.path.length < 2) continue;
    if (range.kind === 'escarpment') continue; // drawn as a cliff line, see escarpmentSvg
    const width = range.width ?? 1.5,
      old = range.kind === 'old';
    const rows = width > 2.2 ? 3 : width > 1.1 ? 2 : 1;
    const peakH = old ? Math.min(1.5, 0.95 + width * 0.3) : Math.min(2.6, 1.15 + width * 0.5);
    const step = peakH * (old ? 1.05 : 0.95);
    const points = resample(range.path, step);
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)],
        b = points[Math.min(points.length - 1, i + 1)];
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.hypot(dx, dy) || 1;
      // the ends of a range taper: lower peaks, a single row
      const end = Math.min(i, points.length - 1 - i);
      const taper = Math.min(1, 0.55 + end * 0.18);
      for (let row = 0; row < rows; row++) {
        if (taper < 0.8 && row !== Math.floor(rows / 2)) continue;
        const offset = (row - (rows - 1) / 2) * width * 0.7 + (random() - 0.5) * width * 0.3;
        const crest = 1 - Math.abs(row - (rows - 1) / 2) * 0.3;
        glyphs.push({
          kind: 'peak',
          worn: old,
          x: p[0] - (dy / len) * offset + (random() - 0.5) * step * 0.4,
          y: p[1] + (dx / len) * offset,
          h: peakH * taper * crest * (0.8 + random() * 0.35),
          snow: !!range.snow && !old && crest > 0.8 && random() > 0.2,
          dark: range.rock === 'dark',
          seed: random(),
        });
      }
    });
  }
  for (const hill of w.hills) {
    // a lone peak (a "Lonely Mountain", a volcano standing alone): one great mountain and nothing round it
    if (hill.peak) {
      glyphs.push({
        kind: 'peak',
        lone: true, // kept even where a stream rises on its flank
        x: hill.x,
        y: hill.y + 0.4,
        // a low one (a hill a village sits under) is a worn knoll, a high one a great mountain
        worn: (hill.height ?? 1) < 0.6,
        h: Math.min(4, 0.8 + (hill.height ?? 1) * 2.2),
        snow: !!hill.snow,
        seed: random(),
      });
      continue;
    }
    // a named hill is a landmark of the story (a lookout, a tooth of rock): one worn peak marks it
    if (hill.name)
      glyphs.push({
        kind: 'peak',
        worn: true,
        x: hill.x,
        y: hill.y + 0.3,
        h: Math.min(1.5, 0.9 + Math.max(hill.rx ?? 1, hill.ry ?? 1) * 0.3),
        snow: false,
        seed: random(),
      });
    const n =
      Math.max(2, Math.round(((hill.rx ?? 2) * (hill.ry ?? 2)) / 1.2)) - (hill.name ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const t = random() * Math.PI * 2,
        r = Math.sqrt(random());
      glyphs.push({
        kind: 'hill',
        x: hill.x + Math.cos(t) * r * (hill.rx ?? 2) * 0.8,
        y: hill.y + Math.sin(t) * r * (hill.ry ?? 2) * 0.8,
        h: 0.55 + random() * 0.3,
        snow: false,
        seed: random(),
      });
    }
  }
  for (const v of w.volcanoes)
    glyphs.push({ kind: 'volcano', x: v.x, y: v.y, h: 1.5, snow: false, seed: random() });
  // a river runs between the peaks, never through one: a peak whose body or foot sits on a river or a
  // lake is left out (streams included: a stream crossing a drawn peak reads as a crack in it)
  const water = waterIndex(w);
  const onWater = g => {
    const b = g.h * (g.kind === 'hill' ? 1.1 : 0.9);
    return [
      [g.x, g.y - g.h * 0.5],
      [g.x, g.y - g.h * 0.2],
      [g.x - b * 0.55, g.y - g.h * 0.08],
      [g.x + b * 0.55, g.y - g.h * 0.08],
    ].some(p => water.near(p, 0.22));
  };
  return fitIslands(
    glyphs.filter(g => g.kind === 'volcano' || g.lone || (footOnLand(g, onLand) && !onWater(g))),
    w,
    { size: g => g.h, set: (g, v) => (g.h = v), share: 0.42, min: 0.35 },
  );
}

/**
 * Tree glyphs for every forest biome, on a jittered grid, kept off rivers and lakes so the water
 * still shows through the forest (gallery forests line the banks instead of covering them).
 * @returns {{ kind: 'broadleaf'|'conifer', x: number, y: number, s: number, fill: string, seed: number }[]}
 */
export function treeGlyphs(world) {
  const w = normalize(world);
  const random = rng(seedOf(w) + 777);
  const water = waterIndex(w);
  const onLand = landTester(w);
  const glyphs = [];
  for (const biome of w.biomes) {
    const style = TREE_STYLE[biome.type];
    if (!style || !Array.isArray(biome.polygon) || biome.polygon.length < 3) continue;
    const box = bounds(biome.polygon),
      s = style.spacing,
      fill = muted(shade(BIOMES[biome.type], style.tone));
    for (let gy = box.y0; gy < box.y1; gy += s * 0.8)
      for (let gx = box.x0 + ((gy / s) % 2) * s * 0.5; gx < box.x1; gx += s) {
        const x = gx + (random() - 0.5) * s * 0.7,
          y = gy + (random() - 0.5) * s * 0.5;
        if (random() > style.cover || !pointInPoly([x, y], biome.polygon)) continue;
        if (water.near([x, y], style.size * 0.9)) continue;
        if (!onLand([x - style.size * 0.6, y]) || !onLand([x + style.size * 0.6, y])) continue;
        // mixed stands: a few conifers in a broadleaf forest, a few birches in the taiga
        const other = random() < (style.mixed ?? 0);
        const kind = other ? (style.icon === 'conifer' ? 'broadleaf' : 'conifer') : style.icon;
        const tone = other ? (kind === 'broadleaf' ? 1.25 : 0.8) : 1;
        glyphs.push({
          kind,
          x,
          y,
          s: style.size * (0.72 + random() * 0.6),
          fill: shade(fill, tone * (0.86 + random() * 0.28)),
          seed: random(),
        });
      }
  }
  return fitIslands(glyphs, w, {
    size: g => g.s,
    set: (g, v) => (g.s = v),
    share: 0.14,
    min: 0.14,
  });
}

/** Points of a peak silhouette: a jagged triangle with a shoulder on each side. */
function peakShape({ x, y, h, seed, worn }) {
  if (worn) h *= 0.85;
  // four silhouettes, picked by the seed, so a range is not one stamp repeated: a shouldered peak,
  // a twin peak, a steep crag and a lopsided peak with a long eastern slope (worn ranges: shouldered
  // or lopsided only, they have no crags)
  const variant = worn ? (seed < 0.5 ? 0 : 3) : Math.floor(seed * 4) % 4;
  const b = h * (worn ? 1.25 : variant === 2 ? 0.75 : 0.95),
    j = (seed - 0.5) * h * 0.18 - (variant === 3 ? b * 0.25 : 0);
  const summit = [x + j, y - h];
  const east = [
    [
      [x + b * 0.35, y - h * (0.5 + seed * 0.1)],
      [x + b * 0.6, y - h * 0.32],
    ],
    [
      [x + b * 0.2, y - h * 0.62],
      [x + b * 0.4, y - h * 0.76],
      [x + b * 0.52, y - h * 0.6],
      [x + b * 0.7, y - h * 0.34],
    ],
    [
      [x + b * 0.25, y - h * 0.62],
      [x + b * 0.45, y - h * 0.48],
      [x + b * 0.7, y - h * 0.18],
    ],
    [
      [x + b * 0.2, y - h * 0.72],
      [x + b * 0.65, y - h * 0.38],
    ],
  ][variant];
  return {
    summit,
    outline: [
      [x - b, y],
      [x - b * 0.55, y - h * (0.42 + seed * 0.12)],
      [x - b * (variant === 2 ? 0.28 : 0.32), y - h * (variant === 2 ? 0.7 : 0.55)],
      summit,
      ...east,
      [x + b, y],
    ],
    // the ridge runs from the summit down towards the base, a little east of centre
    ridge: [summit, [x + b * 0.08 + j * 0.5, y - h * 0.5], [x + b * 0.22, y]],
  };
}

const pts = list => list.map(p => `${f(p[0])},${f(p[1])}`).join(' ');

/** Hachures on the shaded face: short strokes from the ridge down and right. */
function hachures({ h }, ridge, n = 4, outline = null) {
  const b = h * 0.95;
  // the east edge of the silhouette at height y: a hachure never runs past it
  const edge = y => {
    if (!outline) return Infinity;
    const right = outline.slice(3);
    for (let i = 0; i < right.length - 1; i++) {
      const [a, c] = [right[i], right[i + 1]];
      if ((y - a[1]) * (y - c[1]) <= 0 && a[1] !== c[1])
        return a[0] + ((c[0] - a[0]) * (y - a[1])) / (c[1] - a[1]);
    }
    return Infinity;
  };
  let d = '';
  for (let k = 1; k <= n; k++) {
    const t = k / (n + 1);
    const top = [
      ridge[0][0] + (ridge[2][0] - ridge[0][0]) * t,
      ridge[0][1] + (ridge[2][1] - ridge[0][1]) * t,
    ];
    const endY = top[1] + h * 0.16;
    const endX = Math.min(top[0] + b * 0.38 * (1 - t * 0.3), edge(endY) - h * 0.06);
    if (endX - top[0] < h * 0.08) continue;
    d += `M${f(top[0] + h * 0.04)},${f(top[1] + h * 0.02)}L${f(endX)},${f(endY)}`;
  }
  return d;
}

/** The part of a polygon above the horizontal line y = ys (Sutherland-Hodgman against one edge). */
function clipAbove(poly, ys) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    const ina = a[1] <= ys,
      inb = b[1] <= ys;
    if (ina) out.push(a);
    if (ina !== inb) out.push([a[0] + ((b[0] - a[0]) * (ys - a[1])) / (b[1] - a[1]), ys]);
  }
  return out;
}

/**
 * Snow on a peak, inside its silhouette: the face polygons cut at the snow line, with tongues of snow
 * running down the gullies (kept inside the face), white on the lit face and blue-grey in shadow.
 * How far the snow reaches varies from peak to peak (`g.seed`).
 */
function snowCap(g, lit, dark, summit) {
  const depth = 0.2 + ((g.seed * 7.31) % 1) * 0.26;
  const ys = summit[1] + g.h * depth;
  const tongues = (face, fill) => {
    const cap = clipAbove(face, ys);
    if (cap.length < 3) return '';
    // two or three tongues hanging from the cut, only where they stay inside the face
    const xs = cap.filter(p => Math.abs(p[1] - ys) < 1e-6).map(p => p[0]);
    let d = '';
    if (xs.length >= 2) {
      const [x0, x1] = [Math.min(...xs), Math.max(...xs)],
        n = 1 + Math.floor(((g.seed * 3.7) % 1) * 2);
      for (let k = 0; k < n; k++) {
        const cx = x0 + ((k + 0.5) / n) * (x1 - x0),
          half = ((x1 - x0) / n) * (0.3 + ((g.seed * (k + 3) * 2.9) % 1) * 0.2),
          tip = [
            cx + half * (((g.seed * (k + 5) * 3.1) % 1) - 0.5),
            ys + g.h * (0.05 + ((g.seed * (k + 2) * 5.3) % 1) * 0.12),
          ];
        if (pointInPoly(tip, face))
          d += `M${f(cx - half)},${f(ys - 0.001)}L${f(tip[0])},${f(tip[1])}L${f(cx + half)},${f(ys - 0.001)}Z`;
      }
    }
    return (
      `<polygon points="${pts(cap)}" fill="${fill}"/>` +
      (d ? `<path d="${d}" fill="${fill}"/>` : '')
    );
  };
  return tongues(lit, '#f4f6f8') + tongues(dark, '#a9b6c4');
}

/** Spurs on the lit face: two thin ink lines running down from the shoulders, for a drawn look. */
function spurs(g, outline, lw) {
  const [, s1, s2, top] = outline;
  const foot = (p, k) => [p[0] + (g.x - p[0]) * 0.15 - g.h * 0.05 * k, g.y - g.h * 0.12];
  const d = [s2, s1]
    .map((p, k) => {
      const q = foot(p, k + 1);
      return `M${f(p[0] + (top[0] - p[0]) * 0.1)},${f(p[1] + g.h * 0.04)}Q${f((p[0] + q[0]) / 2 + g.h * 0.06)},${f((p[1] + q[1]) / 2)} ${f(q[0])},${f(q[1])}`;
    })
    .join('');
  return `<path d="${d}" stroke="#3e2b1a" stroke-width="${f(lw * 0.45)}" stroke-opacity="0.7" fill="none" stroke-linecap="round"/>`;
}

/** Gradients the mountain faces use (fading towards the foot). */
export const SYMBOL_DEFS =
  '<defs>' +
  [
    ['mLit', '#dcc9a0'],
    ['mDark', '#6e5236'],
    ['mLitV', '#7a6a5e'],
    ['mDarkV', '#33281f'],
    ['mLitD', '#6c6966'],
    ['mDarkD', '#232221'],
  ]
    .map(
      ([id, c]) =>
        `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="0.86" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0.45"/></linearGradient>`,
    )
    .join('') +
  '</defs>';

/**
 * One mountain glyph as SVG. `mode` 'color' draws the sketch symbol (faces, snow, ink outline);
 * 'ink' draws only the lines for the ControlNet guide (outline, ridge, hachures), stroke in currentColor.
 */
export function mountainSvg(g, mode = 'color') {
  const ink = mode === 'ink';
  if (g.kind === 'hill') {
    const b = g.h * 1.1,
      { x, y, h } = g;
    const dome = `M${f(x - b)},${f(y)} C${f(x - b * 0.6)},${f(y - h * 0.9)} ${f(x + b * 0.5)},${f(y - h * 0.95)} ${f(x + b)},${f(y)}`;
    const shadow = `M${f(x + b * 0.15)},${f(y - h * 0.62)} C${f(x + b * 0.5)},${f(y - h * 0.5)} ${f(x + b * 0.7)},${f(y - h * 0.25)} ${f(x + b * 0.78)},${f(y - h * 0.05)}`;
    if (ink) return `<path d="${dome}"/><path d="${shadow}" stroke-width="${f(h * 0.05)}"/>`;
    return (
      `<path d="${dome} Z" fill="#c2ad7e" fill-opacity="1"/>` +
      `<path d="${shadow} L${f(x + b)},${f(y)} Z" fill="#8e7650" opacity="0.8"/>` +
      `<path d="${dome}" fill="none" stroke="#4a3622" stroke-width="${f(h * 0.08)}" stroke-linecap="round"/>`
    );
  }
  const { outline, ridge, summit } = peakShape(g);
  const lit = [...outline.slice(0, 4), ...ridge.slice(1)];
  const dark = [...ridge, ...outline.slice(3).reverse()];
  const hach = hachures(g, ridge, g.h > 1.4 ? 5 : 3, outline);
  if (ink)
    return (
      `<polyline points="${pts(outline)}"/><polyline points="${pts(ridge)}"/>` +
      `<path d="${hach}" stroke-width="${f(g.h * 0.035)}"/>` +
      (g.kind === 'volcano'
        ? `<path d="M${f(summit[0] - g.h * 0.12)},${f(summit[1] - g.h * 0.12)}q${f(g.h * 0.12)},${f(-g.h * 0.2)} ${f(g.h * 0.24)},0"/>`
        : '')
    );
  const lw = f(Math.max(0.05, g.h * (mode === 'map' ? 0.04 : 0.05)));
  // opaque faces: any painted ghost of the shape underneath is covered
  const [litA, darkA] = [1, 1];
  let svg =
    // faces fade out towards the foot, so a peak rises out of the land instead of standing on a
    // hard horizontal base (rows of flat bases read as stacked boxes)
    `<polygon points="${pts(lit)}" fill="url(#${g.kind === 'volcano' ? 'mLitV' : g.dark ? 'mLitD' : 'mLit'})" fill-opacity="${litA}"/>` +
    `<polygon points="${pts(dark)}" fill="url(#${g.kind === 'volcano' ? 'mDarkV' : g.dark ? 'mDarkD' : 'mDark'})" fill-opacity="${darkA}"/>` +
    spurs(g, outline, lw) +
    `<path d="${hach}" stroke="#3e2b1a" stroke-width="${f(lw * 0.7)}" fill="none" stroke-linecap="round"/>`;
  if (g.snow) svg += snowCap(g, lit, dark, summit);
  if (g.kind === 'volcano') {
    // a glowing crater, two lava streaks down the slopes and a wisp of smoke
    const [sx, sy] = summit,
      h = g.h;
    svg +=
      `<path d="M${f(sx - h * 0.04)},${f(sy + h * 0.06)}q${f(-h * 0.12)},${f(h * 0.25)} ${f(-h * 0.16)},${f(h * 0.5)}M${f(sx + h * 0.05)},${f(sy + h * 0.06)}q${f(h * 0.06)},${f(h * 0.2)} ${f(h * 0.2)},${f(h * 0.38)}" stroke="#d2522a" stroke-width="${f(h * 0.045)}" fill="none" stroke-linecap="round" opacity="0.9"/>` +
      `<ellipse cx="${f(sx)}" cy="${f(sy + h * 0.03)}" rx="${f(h * 0.15)}" ry="${f(h * 0.055)}" fill="#e0622e" stroke="#7a1d0e" stroke-width="${f(h * 0.02)}"/>`;
    if (mode === 'map')
      svg += `<path d="M${f(sx)},${f(sy - h * 0.04)}c${f(-h * 0.15)},${f(-h * 0.15)} ${f(h * 0.12)},${f(-h * 0.25)} ${f(-h * 0.02)},${f(-h * 0.42)}c${f(-h * 0.1)},${f(-h * 0.12)} ${f(h * 0.14)},${f(-h * 0.2)} ${f(h * 0.06)},${f(-h * 0.34)}" stroke="#8d8a86" stroke-width="${f(h * 0.07)}" fill="none" stroke-linecap="round" opacity="0.55"/>`;
  }
  svg += `<polyline points="${pts(outline)}" fill="none" stroke="#3e2b1a" stroke-width="${lw}" stroke-linejoin="round"/>`;
  svg += `<polyline points="${pts(ridge)}" fill="none" stroke="#3e2b1a" stroke-width="${f(lw * 0.8)}" stroke-linejoin="round"/>`;
  return svg;
}

/**
 * One tree glyph as SVG ('color' for the map and sketch, 'ink' for the guide). Each tree gets its own
 * small distortion (width, height, lean) from its seed, on top of its build, so no two trees in a
 * forest are the same stamp.
 */
export function treeSvg(t, mode = 'color') {
  const seed = t.seed ?? 0;
  const frac = k => (seed * k) % 1;
  const sx = 0.86 + frac(17.3) * 0.28,
    sy = 0.88 + frac(29.1) * 0.26,
    lean = (frac(43.7) - 0.5) * 0.2;
  const m = [sx, 0, lean * sy, sy, t.x - sx * t.x - lean * sy * t.y, t.y - sy * t.y].map(f);
  return `<g transform="matrix(${m.join(' ')})">${treeShape(t, mode)}</g>`;
}

function treeShape(t, mode) {
  const { x, y, s } = t;
  const v = Math.floor((t.seed ?? 0) * 3);
  if (t.kind === 'conifer') {
    // three builds: a standard spruce, a slim tall fir and a short wide pine with three tiers
    const wide = [1, 0.8, 1.2][v],
      tall = [2.1, 2.5, 1.8][v];
    const top = [x, y - s * tall];
    const left =
      v === 2
        ? [
            [x - s * 0.62 * wide, y - s * 0.25],
            [x - s * 0.3 * wide, y - s * 0.75],
            [x - s * 0.5 * wide, y - s * 0.75],
            [x - s * 0.2 * wide, y - s * 1.25],
            [x - s * 0.36 * wide, y - s * 1.25],
          ]
        : [
            [x - s * 0.62 * wide, y - s * 0.25],
            [x - s * 0.36 * wide, y - s * 0.95],
            [x - s * 0.5 * wide, y - s * 0.95],
          ];
    const right = left.map(([px, py]) => [2 * x - px, py]).reverse();
    const outline = [...left, top, ...right];
    if (mode === 'ink') return `<polygon points="${pts(outline)}"/>`;
    return (
      `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x)}" y2="${f(y - s * 0.3)}" stroke="#4a3622" stroke-width="${f(s * 0.16)}"/>` +
      `<polygon points="${pts(outline)}" fill="${t.fill}" stroke="#1f2a1a" stroke-width="${f(s * 0.1)}" stroke-linejoin="round"/>` +
      `<polygon points="${pts([top, ...right, [x, y - s * 0.25]])}" fill="#000" opacity="0.22"/>`
    );
  }
  // a broad crown: three bumps on top, flat-ish base, shadow on the lower right
  const r = s * [0.62, 0.52, 0.72][v],
    cy = y - s * [0.75, 0.95, 0.68][v];
  const crown =
    v === 1
      ? // a tall oval crown (poplar, cypress-like)
        `M${f(x - r * 0.8)},${f(cy + r * 0.4)} C${f(x - r * 0.95)},${f(cy - r * 0.6)} ${f(x - r * 0.3)},${f(cy - r * 1.7)} ${f(x)},${f(cy - r * 1.7)} C${f(x + r * 0.35)},${f(cy - r * 1.7)} ${f(x + r * 0.95)},${f(cy - r * 0.6)} ${f(x + r * 0.8)},${f(cy + r * 0.4)} q${f(-r * 0.8)},${f(r * 0.35)} ${f(-r * 1.6)},0 Z`
      : v === 2
        ? // a wide crown with four bumps (oak-like)
          `M${f(x - r)},${f(cy + r * 0.3)} a${f(r * 0.42)},${f(r * 0.42)} 0 0 1 ${f(r * 0.2)},${f(-r * 0.75)} a${f(r * 0.45)},${f(r * 0.45)} 0 0 1 ${f(r * 0.75)},${f(-r * 0.3)} a${f(r * 0.45)},${f(r * 0.45)} 0 0 1 ${f(r * 0.75)},${f(r * 0.2)} a${f(r * 0.42)},${f(r * 0.42)} 0 0 1 ${f(r * 0.3)},${f(r * 0.85)} q${f(-r)},${f(r * 0.4)} ${f(-r * 2)},0 Z`
        : `M${f(x - r)},${f(cy + r * 0.35)} a${f(r * 0.5)},${f(r * 0.5)} 0 0 1 ${f(r * 0.35)},${f(-r * 0.95)} a${f(r * 0.55)},${f(r * 0.55)} 0 0 1 ${f(r * 1.1)},${f(-r * 0.12)} a${f(r * 0.5)},${f(r * 0.5)} 0 0 1 ${f(r * 0.55)},${f(r * 1.07)} q${f(-r)},${f(r * 0.45)} ${f(-r * 2)},0 Z`;
  if (mode === 'ink') return `<path d="${crown}"/>`;
  return (
    `<ellipse cx="${f(x + s * 0.15)}" cy="${f(y)}" rx="${f(r * 0.9)}" ry="${f(r * 0.3)}" fill="#000" opacity="0.18"/>` +
    `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x)}" y2="${f(cy + r * 0.3)}" stroke="#4a3622" stroke-width="${f(s * 0.14)}"/>` +
    `<path d="${crown}" fill="${t.fill}" stroke="#1f2a1a" stroke-width="${f(s * 0.09)}" stroke-linejoin="round"/>` +
    `<path d="M${f(x + r * 0.15)},${f(cy - r * 0.5)} a${f(r * 0.6)},${f(r * 0.6)} 0 0 1 ${f(r * 0.6)},${f(r * 0.9)} q${f(-r * 0.4)},${f(r * 0.3)} ${f(-r * 0.9)},${f(r * 0.25)}" fill="#000" opacity="0.25"/>` +
    `<ellipse cx="${f(x - r * 0.35)}" cy="${f(cy - r * 0.35)}" rx="${f(r * 0.32)}" ry="${f(r * 0.22)}" fill="#fff" opacity="0.28"/>`
  );
}

/**
 * Every symbol of the world, drawn back to front (by base y), as one SVG fragment.
 * @param {'color'|'ink'} mode
 */
export function symbolsSvg(world, mode = 'color', { trees = true, mountains = true } = {}) {
  const all = [
    ...(mountains
      ? mountainGlyphs(world).map(g => ({ y: g.y, svg: () => mountainSvg(g, mode) }))
      : []),
    ...(trees
      ? treeGlyphs(world).map(t => ({
          y: t.y,
          svg: () => treeSvg(t, mode === 'map' ? 'color' : mode),
        }))
      : []),
  ].sort((a, b) => a.y - b.y);
  return (mode === 'ink' ? '' : SYMBOL_DEFS) + all.map(g => g.svg()).join('');
}

const WATER_EDGE = '#2c5d86',
  WATER_FILL = '#4a8ac0';

/** Rivers as crisp double strokes (dark bank, water), widest for major rivers, thin for streams. */
/**
 * A lake's shoreline: the lake's ellipse with a wandering, irregular edge (low harmonics, so it
 * has bays and points rather than a ragged rim), always the same for the same lake.
 * @returns {number[][]} closed outline (first point not repeated)
 */
export function lakeShape(lake, grow = 1, salt = 0) {
  const rx = (lake.rx ?? 1) * grow,
    ry = (lake.ry ?? 0.6) * grow;
  const random = rng(Math.round(lake.x * 977 + lake.y * 131) + 17 + salt);
  const waves = [2, 3, 5, 7, 11, 13, 17].map((k, i) => ({
    k,
    a: [0.13, 0.1, 0.06, 0.04, 0.025, 0.018, 0.01][i] * (0.6 + random() * 0.8),
    p: random() * Math.PI * 2,
  }));
  const n = 120;
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    const r = 1 + waves.reduce((sum, w) => sum + w.a * Math.sin(w.k * t + w.p), 0);
    return [lake.x + Math.cos(t) * rx * r, lake.y + Math.sin(t) * ry * r];
  });
}

const closedD = pts => `M${pts.map(p => `${f(p[0])},${f(p[1])}`).join('L')}Z`;

/**
 * A lake as a drawn map lake: an irregular shore, pale shallows along it and deeper water inside, an
 * ink shoreline and two broken water lines following the shore. A salt lake sits in a pale crust.
 */
/** Salt crust stipple: fine dots between the shore and the crust's edge. */
function saltStipple(lake) {
  const random = rng(Math.round(lake.x * 31 + lake.y * 7) + 5);
  const crust = lakeShape(lake, 1.4, 99),
    shore = lakeShape(lake);
  let d = '';
  for (let i = 0; i < 140; i++) {
    const t = Math.floor(random() * crust.length),
      k = random();
    const p = [
      shore[t][0] + (crust[t][0] - shore[t][0]) * k,
      shore[t][1] + (crust[t][1] - shore[t][1]) * k,
    ];
    d += `M${f(p[0])},${f(p[1])}h0.01`;
  }
  return `<path d="${d}" stroke="#a89a7a" stroke-width="0.07" stroke-linecap="round" opacity="0.6"/>`;
}

export function lakeSvg(lake) {
  const shore = lakeShape(lake);
  const ring = k => closedD(lakeShape(lake, k));
  const deep = lake.salt ? '#6fb0b8' : '#3f7fae',
    shallow = lake.salt ? '#a9d6d4' : '#7fb6d2';
  return (
    (lake.salt
      ? `<path d="${closedD(lakeShape(lake, 1.4, 99))}" fill="#efe9da" fill-opacity="0.8" stroke="#9c8f72" stroke-width="0.05" stroke-dasharray="0.12 0.1"/>` +
        saltStipple(lake)
      : '') +
    `<path d="${closedD(shore)}" fill="${shallow}"/>` +
    `<path d="${ring(0.72)}" fill="${deep}" opacity="0.85"/>` +
    `<g fill="none" stroke="${WATER_EDGE}" stroke-linecap="round" stroke-opacity="0.45" stroke-width="0.045">` +
    `<path d="${ring(0.84)}" stroke-dasharray="0.9 0.35 0.3 0.35"/><path d="${ring(0.62)}" stroke-dasharray="0.5 0.6"/></g>` +
    `<path d="${closedD(shore)}" fill="none" stroke="${WATER_EDGE}" stroke-width="0.09" stroke-linejoin="round"/>`
  );
}

export function riversSvg(world) {
  const w = normalize(world);
  const width = r => (r.major ? 0.34 : r.stream ? 0.09 : 0.2);
  const d = r => smoothPathD(r.path);
  const rivers = w.rivers.filter(r => Array.isArray(r.path) && r.path.length >= 2);
  const lakes = w.lakes.map(l => lakeSvg(l)).join('');
  return (
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    rivers
      .map(r => `<path d="${d(r)}" stroke="${WATER_EDGE}" stroke-width="${f(width(r) + 0.08)}"/>`)
      .join('') +
    rivers
      .map(r => `<path d="${d(r)}" stroke="${WATER_FILL}" stroke-width="${f(width(r))}"/>`)
      .join('') +
    `</g>${lakes}`
  );
}

/** Open ground marks: sparse grass tufts, tundra shrubs and dune arcs, so plains are drawn, not a blur. */
const GROUND_STYLE = {
  grassland: { mark: 'tuft', spacing: 2.2, cover: 0.55, color: '#4e5a2c' },
  farmland: { mark: 'tuft', spacing: 2.6, cover: 0.35, color: '#5d5a2e' },
  savanna: { mark: 'tuft', spacing: 2.4, cover: 0.5, color: '#6b5d2a' },
  mediterranean: { mark: 'tuft', spacing: 2.6, cover: 0.4, color: '#55582c' },
  semi_arid: { mark: 'tuft', spacing: 3, cover: 0.35, color: '#72603a' },
  tundra: { mark: 'tuft', spacing: 1.5, cover: 0.6, color: '#4c5544', scale: 0.7 },
  desert: { mark: 'dune', spacing: 2.6, cover: 0.45, color: '#9a7a44' },
};

/**
 * Tundra washes: the painter tends to render cold plains as a pale blue-grey fog; a multiplied moss
 * tint gives them a definite colour while keeping the painted texture.
 */
export function biomeWashSvg(world) {
  const w = normalize(world);
  const d = w.biomes
    .filter(b => b.type === 'tundra' && Array.isArray(b.polygon) && b.polygon.length >= 3)
    .map(b => `M${b.polygon.map(p => `${f(p[0])},${f(p[1])}`).join('L')}Z`)
    .join('');
  return d
    ? `<filter id="wash-soft"><feGaussianBlur stdDeviation="0.4"/></filter><path d="${d}" fill="#aaa678" opacity="0.75" filter="url(#wash-soft)" style="mix-blend-mode:multiply"/>`
    : '';
}

/** A grass tuft: two to four blades of varied length and lean, never the same stamp twice. */
function tuftD(x, y, k, random) {
  const n = 2 + Math.floor(random() * 3);
  let d = '';
  for (let i = 0; i < n; i++) {
    const at = (i - (n - 1) / 2) * 0.16 * k + (random() - 0.5) * 0.05 * k;
    const lean = at * 0.45 + (random() - 0.5) * 0.12 * k,
      len = (0.24 + random() * 0.18) * k * (i === Math.floor(n / 2) ? 1.15 : 1);
    d += `M${f(x + at)},${f(y)}q${f(lean * 0.3)},${f(-len * 0.5)} ${f(lean)},${f(-len)}`;
  }
  return d;
}

export function groundMarksSvg(world) {
  const w = normalize(world);
  const random = rng(seedOf(w) + 5150);
  const water = waterIndex(w);
  const onLand = landTester(w);
  const groups = {};
  for (const biome of w.biomes) {
    const st = GROUND_STYLE[biome.type];
    if (!st || !Array.isArray(biome.polygon) || biome.polygon.length < 3) continue;
    const box = bounds(biome.polygon),
      sp = st.spacing;
    let d = '';
    for (let gy = box.y0; gy < box.y1; gy += sp * 0.75)
      for (let gx = box.x0 + ((gy / sp) % 2) * sp * 0.5; gx < box.x1; gx += sp) {
        const x = gx + (random() - 0.5) * sp * 0.8,
          y = gy + (random() - 0.5) * sp * 0.6,
          k = (st.scale ?? 1) * (0.8 + random() * 0.4);
        if (random() > st.cover || !pointInPoly([x, y], biome.polygon)) continue;
        if (water.near([x, y], 0.6) || !onLand([x - 0.5, y]) || !onLand([x + 0.5, y])) continue;
        if (st.mark === 'dune')
          d += `M${f(x - 0.55 * k)},${f(y)}q${f(0.35 * k)},${f(-0.28 * k)} ${f(0.75 * k)},${f(-0.05 * k)}q${f(0.2 * k)},${f(0.08 * k)} ${f(0.35 * k)},${f(0.2 * k)}`;
        else d += tuftD(x, y, k, random);
      }
    if (d) (groups[st.color] ??= []).push(d);
  }
  return Object.entries(groups)
    .map(
      ([c, ds]) =>
        `<path d="${ds.join('')}" fill="none" stroke="${c}" stroke-width="0.07" stroke-linecap="round" stroke-opacity="0.75"/>`,
    )
    .join('');
}

/**
 * Low cloud along every range with `mist: true`: soft, blurred bands lying in the valleys between the
 * peaks (drawn under the mountain symbols, so the summits rise out of it).
 */
export function mistSvg(world) {
  const w = normalize(world);
  const random = rng(seedOf(w) + 9090);
  let out = '';
  for (const range of w.mountains) {
    if (!range.mist || !Array.isArray(range.path) || range.path.length < 2) continue;
    const width = range.width ?? 1.5;
    for (const [x, y] of resample(range.path, 1)) {
      const off = (random() - 0.5) * width * 2.2;
      out += `<ellipse cx="${f(x + off)}" cy="${f(y + (random() - 0.3) * width)}" rx="${f(1.6 + random() * 1.4)}" ry="${f(0.45 + random() * 0.35)}"/>`;
    }
  }
  if (!out) return '';
  return (
    `<filter id="mist-blur" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="0.5"/></filter>` +
    `<g id="mist" fill="#eef0f2" opacity="0.72" filter="url(#mist-blur)">${out}</g>`
  );
}

/**
 * Narrow water along the coast: the painter often closes fjords and thin inlets of the drawn coast
 * with land. A band of sea colour along the coastline, clipped to the sea, opens them again and gives
 * the open coast the light shallow-water rim of a drawn map.
 */
/** Distance from the coast (map units) and strength of each echo line, nearest first. */
export const COAST_RIPPLES = [
  [0.6, 0.5],
  [1.1, 0.38],
  [1.7, 0.27],
  [2.4, 0.16],
];

/**
 * Echoes of the coastline out at sea, the mark of the old engraved map: lines that repeat the coast
 * at growing distances, each fainter than the last. Each line is a ring cut from a mask: the coast
 * stroked twice the distance wide, minus the same stroke a line's width narrower. Drawn from the
 * outermost in, so the nearer rings overwrite the farther ones where islands crowd together.
 */
function coastRipples(d, W, H) {
  const lw = 0.07;
  const rings = [...COAST_RIPPLES]
    .reverse()
    .map(([r, a]) => {
      const g = Math.round(255 * a);
      return (
        `<path d="${d}" stroke="rgb(${g},${g},${g})" stroke-width="${f(2 * r + lw)}"/>` +
        `<path d="${d}" stroke="#000" stroke-width="${f(2 * r - lw)}"/>`
      );
    })
    .join('');
  return (
    `<mask id="ripplemask" maskUnits="userSpaceOnUse" x="0" y="0" width="${f(W)}" height="${f(H)}"><g fill="none" stroke-linejoin="round">${rings}</g></mask>` +
    `<g id="coast-ripples" clip-path="url(#seaclip)"><rect width="${f(W)}" height="${f(H)}" fill="#24506a" mask="url(#ripplemask)"/></g>`
  );
}

function coastWaterSvg(world, land) {
  const { W, H } = frameOf(normalize(world));
  const d = land.polys.map(p => polyD(p)).join('');
  return (
    `<clipPath id="seaclip"><path clip-rule="evenodd" d="M0,0H${f(W)}V${f(H)}H0Z${d}"/></clipPath>` +
    `<g clip-path="url(#seaclip)" fill="none" stroke-linejoin="round"><path d="${d}" stroke="#3d7590" stroke-width="0.7" stroke-opacity="0.85"/><path d="${d}" stroke="#6aa2b8" stroke-width="0.3" stroke-opacity="0.6"/></g>` +
    (world.meta?.ripples === false ? '' : coastRipples(d, W, H))
  );
}

/** The ink coastline, opened where rivers reach the sea. */
function coastlineSvg(world, coastInner) {
  const { W, H } = frameOf(normalize(world));
  const holes = riverMouths(world)
    .map(m => `<circle cx="${f(m.x)}" cy="${f(m.y)}" r="${f(m.r)}" fill="#000"/>`)
    .join('');
  return (
    `<mask id="mouths" maskUnits="userSpaceOnUse" x="0" y="0" width="${f(W)}" height="${f(H)}"><rect width="${f(W)}" height="${f(H)}" fill="#fff"/>${holes}</mask>` +
    `<g id="coastline" mask="url(#mouths)" fill="none" stroke="#2b2418" stroke-width="0.13" stroke-linejoin="round">${coastInner}</g>\n`
  );
}

/**
 * Where rivers meet the sea: the first point of each river path that leaves the land, or, for a
 * river that stops just short of the coast, the point just past its end.
 * @returns {{ x: number, y: number, r: number }[]}
 */
export function riverMouths(world) {
  const w = normalize(world);
  const onLand = landTester(w);
  const out = [];
  for (const r of w.rivers) {
    if (!Array.isArray(r.path) || r.path.length < 2) continue;
    const pts = resample(r.path, 0.15);
    let mouth = pts.find(p => !onLand(p));
    if (!mouth) {
      const [a, b] = [pts.at(-2), pts.at(-1)],
        len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const past = [b[0] + ((b[0] - a[0]) / len) * 0.5, b[1] + ((b[1] - a[1]) / len) * 0.5];
      if (!onLand(past)) mouth = past;
    }
    if (mouth) out.push({ x: mouth[0], y: mouth[1], r: r.major ? 0.45 : r.stream ? 0.2 : 0.32 });
  }
  return out;
}

const FACING = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
/** The unit vector a cliff faces: `face` is a compass point (n, ne, e, se, s, sw, w, nw). */
export function facing(face = 's') {
  const v = [...String(face).toLowerCase()].reduce(
    (acc, ch) => (FACING[ch] ? [acc[0] + FACING[ch][0], acc[1] + FACING[ch][1]] : acc),
    [0, 0],
  );
  const len = Math.hypot(v[0], v[1]);
  return len ? [v[0] / len, v[1] / len] : [0, 1];
}

/**
 * Escarpments (`mountains[]` with `kind: "escarpment"`): the edge of a plateau, drawn the way
 * topographic and illustrated maps draw a cliff. An ink line runs along the top edge, a pale rim lies
 * on the high side, and tapered hachures, long and short in turn, hang down the face toward `face`
 * (the low side, a compass point; south by default). No peaks are drawn along it.
 */
export function escarpmentSvg(world) {
  const w = normalize(world);
  const random = rng(seedOf(w) + 2718);
  let out = '';
  for (const range of w.mountains) {
    if (range.kind !== 'escarpment' || !Array.isArray(range.path) || range.path.length < 2)
      continue;
    const pts = resample(range.path, 0.3),
      down = facing(range.face),
      reach = Math.min(1.4, 0.45 + (range.width ?? 1) * 0.3);
    let ticks = '';
    pts.forEach((p, k) => {
      const a = pts[Math.max(0, k - 1)],
        b = pts[Math.min(pts.length - 1, k + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      if (n[0] * down[0] + n[1] * down[1] < 0) n = [-n[0], -n[1]];
      const t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const end = Math.min(k, pts.length - 1 - k),
        taper = Math.min(1, 0.4 + end * 0.2);
      const l = reach * taper * (k % 2 ? 0.55 : 1) * (0.85 + random() * 0.3),
        half = 0.06;
      const s = [p[0] + n[0] * 0.04, p[1] + n[1] * 0.04],
        tip = [
          p[0] + n[0] * l + t[0] * (random() - 0.5) * 0.08,
          p[1] + n[1] * l + t[1] * (random() - 0.5) * 0.08,
        ];
      ticks += `M${f(s[0] - t[0] * half)},${f(s[1] - t[1] * half)} L${f(tip[0])},${f(tip[1])} L${f(s[0] + t[0] * half)},${f(s[1] + t[1] * half)} Z `;
    });
    const d = smoothPathD(range.path);
    // the face in shadow: a soft band on the low side, under the hachures
    const face = range.path.map(p => [
      p[0] + down[0] * reach * 0.42,
      p[1] + down[1] * reach * 0.42,
    ]);
    const rim = range.path.map(p => [p[0] - down[0] * 0.09, p[1] - down[1] * 0.09]);
    out +=
      `<path d="${smoothPathD(face)}" fill="none" stroke="#5a4530" stroke-opacity="0.2" stroke-width="${f(reach * 0.85)}" stroke-linecap="butt" stroke-linejoin="round"/>` +
      `<path d="${ticks.trim()}" fill="#5a4530" fill-opacity="0.8"/>` +
      `<path d="${smoothPathD(rim)}" fill="none" stroke="#f1e6c8" stroke-opacity="0.7" stroke-width="0.07" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="${d}" fill="none" stroke="#3e2f20" stroke-width="0.11" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return out ? `<g id="escarpments" clip-path="url(#landclip)">${out}</g>\n` : '';
}

/**
 * The information layer of the final map, drawn crisp over the painting: sea band, ink coastline,
 * rivers and lakes, ground marks, mist, mountains and trees. The painting gives colour and texture;
 * what a reader must read (a range, a forest, a river, the coast) never depends on how sharp the
 * painting is when zoomed in.
 *
 * Order matters: the symbols come after the coastline (a tree or a peak at the shore is drawn over
 * it, never cut by it); rivers are clipped to the land and the coastline is opened at their mouths,
 * so a river flows into the sea instead of running over it.
 * @param {object} world
 * @param {{ polys: number[][][] } | undefined} land  buildLand() result: draws the ink coastline
 * @param {string} [coastInner]  the land outline as SVG elements (landClipInner)
 */
export function mapSymbolsLayer(world, land, coastInner) {
  return (
    (land ? `<g id="coast-water">${coastWaterSvg(world, land)}</g>\n` : '') +
    `<g id="biome-wash" clip-path="url(#landclip)">${biomeWashSvg(world)}</g>\n` +
    (coastInner ? coastlineSvg(world, coastInner) : '') +
    `<g id="water-lines" clip-path="url(#landclip)">${riversSvg(world)}</g>\n` +
    // one opacity for the whole layer (no stacking where symbols overlap) and a paper grain, so the
    // symbols sit in the painting instead of floating on it as flat clip-art
    `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="2" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0.5  0 0 0 0 0.45  0 0 0 0 0.38  0 0 0 0.55 0" result="g"/><feComposite in="g" in2="SourceGraphic" operator="in" result="gi"/><feBlend in="gi" in2="SourceGraphic" mode="multiply"/></filter>\n` +
    `<g id="ground-marks">${groundMarksSvg(world)}</g>\n` +
    // mist lies under the peaks: it fills the valleys between them and the summits rise out of it
    mistSvg(world) +
    escarpmentSvg(world) +
    `<g id="relief-symbols" opacity="0.9" filter="url(#grain)">${symbolsSvg(world, 'map')}</g>\n`
  );
}
