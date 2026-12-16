// Small SVG helpers shared by the composer modules: escaping, number formatting, text styling, symbols.

import { smoothPathD, polyD, resample, pointAlong, pathLength } from '../core/geometry.mjs';

export { LANDMARK_KINDS, ROUTE_KINDS, SEA_FEATURE_KINDS } from '../core/schema.mjs';

export const SERIF = "'Cormorant Garamond','EB Garamond',Georgia,'Times New Roman',serif";
export const SANS = "'Source Sans 3','Segoe UI',Helvetica,Arial,sans-serif";

export const esc = s =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Rounds to 2 decimals and drops trailing zeros: keeps the SVG small and diff-friendly. */
export const f2 = v => +(+v).toFixed(2);

/**
 * Estimated rendered width of a label in map units, without measuring fonts:
 * `wide` is the average glyph advance in em (serif ~0.55, bold/wide caps ~0.62), `letterSpacing` in em.
 */
export const textWidth = (text, size, letterSpacing = 0, wide = 0.55) =>
  [...String(text)].length * size * (wide + letterSpacing);

/**
 * Text presentation attributes. `halo` draws a stroke behind the glyphs (paint-order) so labels stay
 * legible on any painting (`haloWidth`: its width, a share of the font size); `k` scales every length (used for curved text drawn in a x10 space).
 */
export function textAttrs(
  size,
  { k = 1, sans, w, fill, italic, ls, halo, haloWidth = 0.24, shadow } = {},
) {
  let attrs = `font-family="${sans ? SANS : SERIF}" font-size="${f2(size * k)}" font-weight="${w || 600}" fill="${fill}"`;
  if (italic) attrs += ' font-style="italic"';
  if (ls) attrs += ` letter-spacing="${f2(ls * size * k)}"`;
  if (halo)
    attrs += ` stroke="${halo}" stroke-width="${f2(size * haloWidth * k)}" stroke-linejoin="round" paint-order="stroke"`;
  if (shadow) attrs += ' filter="url(#shadow)"';
  return attrs;
}

// ---- map symbols --------------------------------------------------------------------------------

export const citySymbol = (x, y, capital, k = 1) =>
  capital
    ? `<circle cx="${x}" cy="${y}" r="${f2(0.42 * k)}" fill="#fff" stroke="#111" stroke-width="${f2(0.12 * k)}"/><circle cx="${x}" cy="${y}" r="${f2(0.17 * k)}" fill="#111"/>`
    : `<circle cx="${x}" cy="${y}" r="${f2(0.27 * k)}" fill="#111" stroke="#fff" stroke-width="${f2(0.08 * k)}"/>`;

/** Mountain pass: two facing brackets, the classic ")(" topographic sign. */
export function passSymbol(x, y, k = 1) {
  const dx = 0.32 * k,
    dy = 0.55 * k,
    bend = 0.22 * k;
  return `<g fill="none" stroke="#111" stroke-width="${f2(0.16 * k)}" stroke-linecap="round"><path d="M${f2(x - dx - bend)},${f2(y - dy)} Q${f2(x - dx + bend)},${y} ${f2(x - dx - bend)},${f2(y + dy)}"/><path d="M${f2(x + dx + bend)},${f2(y - dy)} Q${f2(x + dx - bend)},${y} ${f2(x + dx + bend)},${f2(y + dy)}"/></g>`;
}

export const volcanoSymbol = (x, y, k = 1) =>
  `<polygon points="${f2(x - 0.45 * k)},${f2(y + 0.35 * k)} ${x},${f2(y - 0.5 * k)} ${f2(x + 0.45 * k)},${f2(y + 0.35 * k)}" fill="#B23A2A" stroke="#111" stroke-width="${f2(0.07 * k)}"/>`;

const INK = '#1d1a16';

/**
 * Landmark icons in the manner of illustrated fantasy maps: a pickaxe striking an ore rock for a mine, crossed
 * swords for a battle, broken columns for a ruin, a pillared temple, a castle, a cave mouth in a rock,
 * a palm over a pool... Each is a list of parts in a unit box (about one map unit across, centred on
 * 0,0): `d` a path, `fill` and/or `stroke` colours, `w` a stroke width. A white outline is drawn
 * under every part first, so an icon reads on any ground.
 */
const BLOOD = '#8e2016',
  ROCK = '#8a7356',
  WATER_ICON = '#4a8ac0',
  PALM = '#3f6d35';
const P = p => `${f2(p[0])},${f2(p[1])}`;
// a mine: one pickaxe striking a rock, chips flying. The pick's iron head is a curved bar across the
// top of the handle, a long point bending down onto the rock and a shorter one behind, held by a
// dark collar; the rock is a faceted lump with a lit face.
const MINE = (() => {
  const foot = [-0.46, 0.4],
    top = [-0.06, -0.14];
  const len = Math.hypot(top[0] - foot[0], top[1] - foot[1]);
  const u = [(top[0] - foot[0]) / len, (top[1] - foot[1]) / len],
    n = [-u[1], u[0]];
  // s across the handle (+ toward the rock), t along it (+ beyond its top)
  const at = (s, t) => [top[0] + n[0] * s + u[0] * t, top[1] + n[1] * s + u[1] * t];
  const head = [
    `M${P(at(-0.24, -0.07))}`,
    `Q${P(at(-0.13, 0.1))} ${P(at(0, 0.1))}`,
    `Q${P(at(0.24, 0.08))} ${P(at(0.38, -0.12))}`,
    `Q${P(at(0.17, 0.02))} ${P(at(0, 0.03))}`,
    `Q${P(at(-0.1, 0.03))} ${P(at(-0.24, -0.07))} Z`,
  ].join(' ');
  const collar = [at(-0.06, -0.06), at(0.06, -0.06), at(0.06, 0.05), at(-0.06, 0.05)];
  return [
    { d: 'M0.06,0.44 L0.12,0.2 L0.24,0.06 L0.35,0.1 L0.43,0.21 L0.5,0.44 Z', fill: '#5a5450' },
    { d: 'M0.12,0.2 L0.24,0.06 L0.28,0.25 L0.2,0.44 L0.06,0.44 Z', fill: '#8a837c' },
    { d: 'M0.36,0.24 L0.4,0.2 L0.43,0.25 L0.39,0.29 Z', fill: '#e0b84a' },
    { d: 'M0.31,0.35 L0.34,0.32 L0.36,0.36 L0.33,0.39 Z', fill: '#e0b84a' },
    { d: `M${P(foot)} L${P(at(0, 0))}`, stroke: '#7a5232', w: 0.08 },
    { d: head, fill: '#9aa0a8', stroke: '#3d4046', w: 0.025 },
    { d: `M${collar.map(P).join(' L')} Z`, fill: '#3d4046' },
  ];
})();
// a sword: a broad steel blade with a pointed tip, a red crossguard, a brown grip and a red pommel
const sword = m => {
  const pommel = [-0.37 * m, 0.37],
    guard = [-0.22 * m, 0.22],
    tip = [0.38 * m, -0.4];
  const len = Math.hypot(tip[0] - guard[0], tip[1] - guard[1]);
  const u = [(tip[0] - guard[0]) / len, (tip[1] - guard[1]) / len],
    n = [-u[1], u[0]];
  const half = 0.055,
    shoulder = [tip[0] - u[0] * 0.13, tip[1] - u[1] * 0.13];
  const blade = [
    [guard[0] + n[0] * half, guard[1] + n[1] * half],
    [shoulder[0] + n[0] * half, shoulder[1] + n[1] * half],
    tip,
    [shoulder[0] - n[0] * half, shoulder[1] - n[1] * half],
    [guard[0] - n[0] * half, guard[1] - n[1] * half],
  ];
  return [
    { d: `M${P(pommel)} L${P(guard)}`, stroke: '#6b4a2b', w: 0.06 },
    { d: `M${blade.map(P).join(' L')} Z`, fill: '#a3a6ab', stroke: '#55585e', w: 0.025 },
    { d: `M${P(guard)} L${P(shoulder)}`, stroke: '#7d8086', w: 0.02 },
    {
      d: `M${P([guard[0] + n[0] * 0.14, guard[1] + n[1] * 0.14])} L${P([guard[0] - n[0] * 0.14, guard[1] - n[1] * 0.14])}`,
      stroke: BLOOD,
      w: 0.06,
    },
    {
      d: `M${f2(pommel[0] - 0.045)},${f2(pommel[1])} a0.045,0.045 0 1 0 0.09,0 a0.045,0.045 0 1 0 -0.09,0`,
      fill: BLOOD,
    },
  ];
};
const ICONS = {
  mine: MINE,
  battle: [...sword(1), ...sword(-1)],
  ruin: [
    { d: 'M-0.32,0.24 L-0.32,-0.22 L-0.26,-0.3 L-0.2,-0.2 L-0.14,-0.26 L-0.14,0.24 Z', fill: INK },
    { d: 'M0.06,0.24 L0.06,-0.04 L0.12,0.02 L0.18,-0.06 L0.24,0 L0.24,0.24 Z', fill: INK },
    { d: 'M-0.42,0.33 L0.42,0.33', stroke: INK, w: 0.09 },
    { d: 'M0.3,0.24 L0.42,0.18 L0.44,0.27 Z', fill: INK },
  ],
  temple: [
    { d: 'M-0.42,-0.1 L0,-0.4 L0.42,-0.1 Z', fill: INK },
    { d: 'M-0.38,-0.06 L0.38,-0.06', stroke: INK, w: 0.06 },
    ...[-0.28, -0.09, 0.09, 0.28].map(x => ({ d: `M${x},-0.03 L${x},0.23`, stroke: INK, w: 0.08 })),
    { d: 'M-0.42,0.29 L0.42,0.29', stroke: INK, w: 0.1 },
  ],
  fort: [
    {
      d: 'M-0.42,0.32 L-0.42,-0.3 L-0.36,-0.3 L-0.36,-0.38 L-0.3,-0.38 L-0.3,-0.3 L-0.24,-0.3 L-0.24,-0.38 L-0.18,-0.38 L-0.18,-0.12 L-0.1,-0.12 L-0.1,-0.2 L-0.03,-0.2 L-0.03,-0.12 L0.03,-0.12 L0.03,-0.2 L0.1,-0.2 L0.1,-0.12 L0.18,-0.12 L0.18,-0.38 L0.24,-0.38 L0.24,-0.3 L0.3,-0.3 L0.3,-0.38 L0.36,-0.38 L0.36,-0.3 L0.42,-0.3 L0.42,0.32 Z',
      fill: INK,
    },
    { d: 'M-0.09,0.32 L-0.09,0.12 A0.09,0.09 0 0 1 0.09,0.12 L0.09,0.32 Z', fill: '#fff' },
  ],
  tower: [
    {
      d: 'M-0.16,0.34 L-0.16,-0.2 L-0.22,-0.2 L-0.22,-0.4 L-0.11,-0.4 L-0.11,-0.3 L-0.04,-0.3 L-0.04,-0.4 L0.04,-0.4 L0.04,-0.3 L0.11,-0.3 L0.11,-0.4 L0.22,-0.4 L0.22,-0.2 L0.16,-0.2 L0.16,0.34 Z',
      fill: INK,
    },
  ],
  cave: [
    {
      d: 'M-0.44,0.3 Q-0.38,-0.32 0,-0.34 Q0.38,-0.32 0.44,0.3 Z',
      fill: ROCK,
      stroke: INK,
      w: 0.06,
    },
    { d: 'M-0.15,0.3 L-0.15,0.06 A0.15,0.15 0 0 1 0.15,0.06 L0.15,0.3 Z', fill: '#120f0c' },
  ],
  oasis: [
    { d: 'M-0.34,0.3 A0.36,0.1 0 0 0 0.38,0.3 A0.36,0.1 0 0 0 -0.34,0.3 Z', fill: WATER_ICON },
    { d: 'M0.02,0.26 Q-0.02,0 -0.06,-0.22', stroke: '#6b4a2b', w: 0.07 },
    {
      d: 'M-0.06,-0.22 Q-0.26,-0.32 -0.38,-0.12 M-0.06,-0.22 Q0.14,-0.34 0.3,-0.14 M-0.06,-0.22 Q-0.2,-0.44 -0.3,-0.4 M-0.06,-0.22 Q0.06,-0.46 0.2,-0.42',
      stroke: PALM,
      w: 0.08,
    },
  ],
  monument: [
    {
      d: 'M0,-0.45 L0.1,-0.32 L0.12,0.18 L0.26,0.18 L0.26,0.32 L-0.26,0.32 L-0.26,0.18 L-0.12,0.18 L-0.1,-0.32 Z',
      fill: INK,
    },
  ],
  port: [
    {
      d: 'M0,-0.22 L0,0.32 M-0.14,-0.1 L0.14,-0.1 M-0.28,0.08 Q-0.24,0.34 0,0.32 Q0.24,0.34 0.28,0.08',
      stroke: INK,
      w: 0.09,
    },
    { d: 'M0,-0.38 A0.08,0.08 0 1 1 0,-0.22 A0.08,0.08 0 1 1 0,-0.38 Z', stroke: INK, w: 0.07 },
  ],
  other: [{ d: 'M0,-0.3 L0.3,0 L0,0.3 L-0.3,0 Z', fill: INK }],
};

const iconPart = (p, halo) =>
  `<path d="${p.d}" fill="${halo ? (p.fill ? '#fff' : 'none') : (p.fill ?? 'none')}"` +
  (halo
    ? ` stroke="#fff" stroke-width="${f2((p.w ?? 0) + 0.12)}"`
    : p.stroke
      ? ` stroke="${p.stroke}" stroke-width="${p.w ?? 0.08}"`
      : '') +
  ' stroke-linecap="round" stroke-linejoin="round"/>';

/** A small, distinct icon per landmark kind (about one map unit across), centred on x, y. */
export function landmarkSymbol(kind, x, y, k = 1) {
  const parts = ICONS[kind] ?? ICONS.other;
  return `<g transform="translate(${f2(x)} ${f2(y)}) scale(${f2(k)})">${parts.map(p => iconPart(p, true)).join('')}${parts.map(p => iconPart(p, false)).join('')}</g>`;
}

/** The SVG for one route line (map units): roads, trails and rail on land, sea lanes on water. */
export function routeStroke(kind, points) {
  const line = (attrs, cap = 'round') =>
    `<polyline points="${points}" fill="none" stroke-linejoin="round" stroke-linecap="${cap}" ${attrs}/>`;
  switch (kind) {
    case 'sea':
      return line(
        'stroke="#f4f1e6" stroke-opacity="0.85" stroke-width="0.13" stroke-dasharray="0.2 0.45"',
      );
    case 'river':
      // a voyage on a river or a lake: fine dark dashes over the river's blue
      return line(
        'stroke="#173a55" stroke-opacity="0.9" stroke-width="0.09" stroke-dasharray="0.25 0.3"',
      );
    case 'rail':
      return (
        line('stroke="#2a2420" stroke-width="0.26"') +
        line('stroke="#f4efe2" stroke-width="0.14" stroke-dasharray="0.45 0.45"', 'butt')
      );
    case 'trail':
      return line(
        'stroke="#5b3d22" stroke-opacity="0.9" stroke-width="0.1" stroke-dasharray="0.08 0.3"',
      );
    default: // road
      return (
        line('stroke="rgba(255,250,235,0.55)" stroke-width="0.3"') +
        line('stroke="#6b4423" stroke-width="0.14" stroke-dasharray="0.6 0.28"')
      );
  }
}

// ---- sea features ---------------------------------------------------------------------------------

/** Patterns used by sea features: reef crosses and shoal stipple. */
export const SEA_PATTERNS = [
  '<pattern id="reefMarks" width="0.6" height="0.5" patternUnits="userSpaceOnUse" patternTransform="rotate(20)"><path d="M0.12,0.25 h0.26 M0.25,0.12 v0.26" stroke="#f6f3e8" stroke-width="0.07" stroke-linecap="round"/></pattern>',
  '<pattern id="shoalDots" width="0.45" height="0.45" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="0.12" cy="0.12" r="0.055" fill="#f1e6c4"/><circle cx="0.34" cy="0.32" r="0.045" fill="#f1e6c4"/></pattern>',
];

/** Arrowheads along a current, every ~5 units, pointing downstream. */
/** Flow-line colour of a current: warm red, cold blue (the atlas convention), or pale. */
const CURRENT_INK = { warm: '#ffb49a', cold: '#a9dcff' };

function currentArrows(path, k, ink) {
  const total = pathLength(path),
    n = Math.max(1, Math.round(total / 5));
  let out = '';
  for (let i = 1; i <= n; i++) {
    const { p, angle } = pointAlong(path, Math.min(0.97, (i - 0.4) / n));
    const a = (angle * Math.PI) / 180,
      s = 0.42 * k;
    const wing = side => [
      p[0] - s * Math.cos(a) + side * s * 0.6 * Math.sin(a),
      p[1] - s * Math.sin(a) - side * s * 0.6 * Math.cos(a),
    ];
    const [l, r] = [wing(1), wing(-1)];
    out += `<polyline points="${f2(l[0])},${f2(l[1])} ${f2(p[0])},${f2(p[1])} ${f2(r[0])},${f2(r[1])}" fill="none" stroke="${ink}" stroke-width="${f2(0.13 * k)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return out;
}

/**
 * One sea feature as map symbols (map units): reefs as crosses in a pale band, shoals as stipple with
 * a dotted edge, currents as dashed flow lines with arrowheads, trenches as a band of dark water.
 */
export function seaFeatureSymbol(s, k = 1) {
  if (s.type === 'reef' || s.type === 'shoal') {
    const d = s.polygons.map(p => polyD(p)).join(' ');
    return s.type === 'reef'
      ? `<path d="${d}" fill-rule="evenodd" fill="#d9efe9" fill-opacity="0.35"/><path d="${d}" fill-rule="evenodd" fill="url(#reefMarks)"/>`
      : `<path d="${d}" fill-rule="evenodd" fill="#e8dcb4" fill-opacity="0.22" stroke="#f1e6c4" stroke-opacity="0.85" stroke-width="${f2(0.08 * k)}" stroke-dasharray="0.12 0.2"/><path d="${d}" fill-rule="evenodd" fill="url(#shoalDots)"/>`;
  }
  const width = s.width ?? 1;
  if (s.type === 'trench') return softTrench(s.path, width * k, '#06182a', 0.07);
  // a wide current gets two parallel flow lines
  const lines = width >= 1.5 ? [-0.35, 0.35] : [0];
  const ink = CURRENT_INK[s.temperature] ?? '#eef8fa';
  return lines
    .map(o => {
      const path = o ? offsetPath(s.path, o * width) : s.path;
      return `<path d="${smoothPathD(path)}" fill="none" stroke="${ink}" stroke-opacity="0.85" stroke-width="${f2(0.12 * k)}" stroke-dasharray="${f2(0.9 * k)} ${f2(0.45 * k)}" stroke-linecap="round"/>${currentArrows(path, k, ink)}`;
    })
    .join('');
}

/**
 * A trench is depth, not an object: stacked strokes, wide and faint outside, narrow inside, each one
 * shorter than the last, so the dark water fades out to the sides and towards both ends.
 */
export function softTrench(path, width, ink, alpha) {
  const pts = resample(path, 0.25);
  return [2.4, 1.9, 1.45, 1.05, 0.7, 0.4]
    .map((w, j) => {
      const cut = Math.floor(pts.length * 0.07 * j);
      const part = pts.slice(cut, pts.length - cut);
      if (part.length < 2) return '';
      return `<path d="${smoothPathD(part)}" fill="none" stroke="${ink}" stroke-opacity="${alpha}" stroke-width="${f2(width * w)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join('');
}

/** The path moved sideways by `o` units (left of the direction of travel for o < 0). */
function offsetPath(path, o) {
  const pts = resample(path, 0.5);
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / len) * o, p[1] + ((b[0] - a[0]) / len) * o];
  });
}

/** Hatch pattern id for a political status, or null for sovereign nations. */
export const hatchFor = status =>
  ({ protectorate: 'hatchP', colony: 'hatchC', disputed: 'hatchD' })[status] ?? null;

const hatch = (id, body) =>
  `<pattern id="${id}" width="0.55" height="0.55" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">${body}</pattern>`;

export const HATCH_PATTERNS = [
  hatch(
    'hatchP',
    '<line x1="0" y1="0" x2="0" y2="0.55" stroke="#6b6b6b" stroke-width="0.07" stroke-opacity="0.8"/>',
  ),
  hatch('hatchC', '<circle cx="0.27" cy="0.27" r="0.07" fill="#6b6b6b" fill-opacity="0.8"/>'),
  hatch(
    'hatchD',
    '<line x1="0" y1="0" x2="0" y2="0.55" stroke="#a02020" stroke-width="0.07" stroke-opacity="0.85"/><line x1="0" y1="0.27" x2="0.55" y2="0.27" stroke="#a02020" stroke-width="0.05" stroke-opacity="0.6"/>',
  ),
];
