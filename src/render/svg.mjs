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
 * legible on any painting; `k` scales every length (used for curved text drawn in a x10 space).
 */
export function textAttrs(size, { k = 1, sans, w, fill, italic, ls, halo, shadow } = {}) {
  let attrs = `font-family="${sans ? SANS : SERIF}" font-size="${f2(size * k)}" font-weight="${w || 600}" fill="${fill}"`;
  if (italic) attrs += ' font-style="italic"';
  if (ls) attrs += ` letter-spacing="${f2(ls * size * k)}"`;
  if (halo)
    attrs += ` stroke="${halo}" stroke-width="${f2(size * 0.24 * k)}" stroke-linejoin="round" paint-order="stroke"`;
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

/** A small, distinct glyph per landmark kind (about one map unit across), centred on x, y. */
export function landmarkSymbol(kind, x, y, k = 1) {
  const u = v => f2(v * k);
  const at = (dx, dy) => `${f2(x + dx * k)},${f2(y + dy * k)}`;
  const white = `stroke="#fff" stroke-width="${u(0.07)}"`;
  switch (kind) {
    case 'fort': // square keep with two merlons
      return `<path d="M${at(-0.32, -0.18)} L${at(-0.32, 0.3)} L${at(0.32, 0.3)} L${at(0.32, -0.18)} L${at(0.16, -0.18)} L${at(0.16, -0.34)} L${at(0.05, -0.34)} L${at(0.05, -0.18)} L${at(-0.05, -0.18)} L${at(-0.05, -0.34)} L${at(-0.16, -0.34)} L${at(-0.16, -0.18)} Z" fill="${INK}" ${white}/>`;
    case 'ruin': // broken column: square outline missing a corner
      return `<path d="M${at(0.05, -0.3)} L${at(-0.3, -0.3)} L${at(-0.3, 0.3)} L${at(0.3, 0.3)} L${at(0.3, -0.05)}" fill="none" stroke="${INK}" stroke-width="${u(0.11)}" stroke-linecap="round"/>`;
    case 'temple': {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.16 : 0.38,
          a = -Math.PI / 2 + (i * Math.PI) / 5;
        pts.push(at(r * Math.cos(a), r * Math.sin(a)));
      }
      return `<polygon points="${pts.join(' ')}" fill="${INK}" ${white}/>`;
    }
    case 'mine': // crossed pick and hammer
    case 'battle': {
      const colour = kind === 'battle' ? '#a3261b' : INK;
      return `<g stroke="${colour}" stroke-width="${u(0.12)}" stroke-linecap="round"><line x1="${f2(x - 0.3 * k)}" y1="${f2(y - 0.3 * k)}" x2="${f2(x + 0.3 * k)}" y2="${f2(y + 0.3 * k)}"/><line x1="${f2(x + 0.3 * k)}" y1="${f2(y - 0.3 * k)}" x2="${f2(x - 0.3 * k)}" y2="${f2(y + 0.3 * k)}"/></g>`;
    }
    case 'monument': // obelisk
      return `<path d="M${at(0, -0.45)} L${at(0.1, -0.32)} L${at(0.12, 0.18)} L${at(0.26, 0.18)} L${at(0.26, 0.32)} L${at(-0.26, 0.32)} L${at(-0.26, 0.18)} L${at(-0.12, 0.18)} L${at(-0.1, -0.32)} Z" fill="${INK}" ${white}/>`;
    case 'oasis':
      return `<circle cx="${x}" cy="${y}" r="${u(0.3)}" fill="#3f7d3a" ${white}/><circle cx="${x}" cy="${y}" r="${u(0.12)}" fill="#4aa3c9"/>`;
    case 'tower':
      // round tower with a crenellated top
      return `<path d="M${at(-0.16, 0.34)} L${at(-0.16, -0.2)} L${at(-0.22, -0.2)} L${at(-0.22, -0.4)} L${at(-0.11, -0.4)} L${at(-0.11, -0.3)} L${at(-0.04, -0.3)} L${at(-0.04, -0.4)} L${at(0.04, -0.4)} L${at(0.04, -0.3)} L${at(0.11, -0.3)} L${at(0.11, -0.4)} L${at(0.22, -0.4)} L${at(0.22, -0.2)} L${at(0.16, -0.2)} L${at(0.16, 0.34)} Z" fill="${INK}" ${white}/>`;
    case 'cave': // arch
      return `<path d="M${at(-0.3, 0.28)} L${at(-0.3, 0)} A${u(0.3)},${u(0.3)} 0 0 1 ${at(0.3, 0)} L${at(0.3, 0.28)} Z" fill="${INK}" ${white}/>`;
    case 'port': // anchor
      return `<g fill="none" stroke="${INK}" stroke-width="${u(0.09)}" stroke-linecap="round"><circle cx="${x}" cy="${f2(y - 0.3 * k)}" r="${u(0.08)}"/><line x1="${x}" y1="${f2(y - 0.22 * k)}" x2="${x}" y2="${f2(y + 0.32 * k)}"/><line x1="${f2(x - 0.14 * k)}" y1="${f2(y - 0.1 * k)}" x2="${f2(x + 0.14 * k)}" y2="${f2(y - 0.1 * k)}"/><path d="M${at(-0.28, 0.08)} Q${at(-0.24, 0.34)} ${at(0, 0.32)} Q${at(0.24, 0.34)} ${at(0.28, 0.08)}"/></g>`;
    default:
      return `<polygon points="${at(0, -0.3)} ${at(0.3, 0)} ${at(0, 0.3)} ${at(-0.3, 0)}" fill="${INK}" ${white}/>`;
  }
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
