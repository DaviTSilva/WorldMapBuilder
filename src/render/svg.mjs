// Small SVG helpers shared by the composer modules: escaping, number formatting, text styling, symbols.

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
