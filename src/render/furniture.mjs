// Map furniture: title, legend and compass rose.
// They are placed first, before any label, each where it covers the least: every candidate spot (the
// corners, and the middle of each edge for the legend) is priced by what lies under it (named seas,
// sea features, cities and landmarks, named rivers and ranges, land), and the cheapest wins. Their
// boxes are reserved as furniture, so no label is ever placed under them.
import { resample } from '../core/geometry.mjs';
import {
  SERIF,
  SANS,
  esc,
  f2,
  textWidth,
  citySymbol,
  passSymbol,
  volcanoSymbol,
  hatchFor,
  routeStroke,
  landmarkSymbol,
  seaFeatureSymbol,
  ROUTE_KINDS,
  SEA_FEATURE_KINDS,
  LANDMARK_KINDS,
} from './svg.mjs';
import { mountainSvg, escarpmentSvg } from './symbols.mjs';

const MARGIN = 1.2;

const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const inBox = ([x, y], b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;

/** What each thing under a piece of furniture costs (see coverCost). */
export const COVER_COST = {
  sea: 60, // a named sea's label (the legend would push it away, or hide it)
  place: 25, // a city or landmark
  symbol: 10, // a volcano or a pass
  seaFeature: 1.5, // per unit of current or trench, per vertex of reef or shoal
  line: 0.5, // per unit of named river or range
  land: 40, // a box entirely over land
};

/**
 * The price of covering `box`: what a reader would lose under it. Named seas cost the most (their name
 * carries the story and they have few other places to go), then cities and landmarks, sea features,
 * named rivers and ranges, and land.
 */
export function coverCost(box, world, landTest) {
  const grown = { x0: box.x0 - 1.5, y0: box.y0 - 1.5, x1: box.x1 + 1.5, y1: box.y1 + 1.5 };
  let cost = 0;
  for (const s of world.seas) {
    const half = Math.max(4, String(s.name).length * 0.5);
    if (overlaps(grown, { x0: s.x - half, y0: s.y - 1, x1: s.x + half, y1: s.y + 1 }))
      cost += COVER_COST.sea;
  }
  for (const p of [...world.cities, ...world.landmarks])
    if (inBox([p.x, p.y], grown)) cost += COVER_COST.place;
  for (const p of [...world.volcanoes, ...world.passes])
    if (inBox([p.x, p.y], box)) cost += COVER_COST.symbol;
  for (const s of world.seaFeatures) {
    const pts = s.path?.length >= 2 ? resample(s.path, 1) : (s.polygons ?? []).flat();
    cost += pts.filter(p => inBox(p, box)).length * COVER_COST.seaFeature;
  }
  // routes count even unnamed: a dashed lane through the title reads as a strike-through
  for (const r of world.routes)
    if (r.path?.length >= 2)
      cost += resample(r.path, 1).filter(p => inBox(p, box)).length * COVER_COST.line;
  for (const f of [...world.rivers, ...world.mountains])
    if (f.name && f.path?.length >= 2)
      cost += resample(f.path, 1).filter(p => inBox(p, box)).length * COVER_COST.line;
  let onLand = 0,
    samples = 0;
  for (let y = box.y0; y <= box.y1; y += 1)
    for (let x = box.x0; x <= box.x1; x += 1.5) {
      samples++;
      if (landTest.inLand([x, y])) onLand++;
    }
  return cost + (samples ? (onLand / samples) * COVER_COST.land : 0);
}

/** Top-left corners for a w x h box: the four corners, and the middle of each edge when `edges`. */
function spots(W, H, w, h, edges) {
  const out = {
    tl: [MARGIN, MARGIN],
    tr: [W - w - MARGIN, MARGIN],
    bl: [MARGIN, H - h - MARGIN],
    br: [W - w - MARGIN, H - h - MARGIN],
  };
  if (edges)
    Object.assign(out, {
      bc: [(W - w) / 2, H - h - MARGIN],
      tc: [(W - w) / 2, MARGIN],
      ml: [MARGIN, (H - h) / 2],
      mr: [W - w - MARGIN, (H - h) / 2],
    });
  return out;
}

/**
 * Places the legend, the title and the compass, in that order (largest first), each at its cheapest
 * free spot, and reserves their boxes as furniture. Returns their SVG.
 */
export function placeFurniture(layout, world, { theme, t, hasBorders, landTest, symbols = false }) {
  const { width: W, height: H } = layout;
  const taken = [];
  const cheapest = (w, h, candidates, pad = 0.3) => {
    let best = null;
    for (const [key, [x, y]] of Object.entries(candidates)) {
      const box = { x0: x - pad, y0: y - pad, x1: x + w + pad, y1: y + h + pad };
      if (taken.some(b => overlaps(b, box))) continue;
      const cost = coverCost(box, world, landTest);
      if (!best || cost < best.cost - 1e-9) best = { key, x, y, box, cost };
    }
    return best;
  };

  // legend: anywhere along the frame
  let legendSvg = '';
  const block = legendBlock(world, {
    t,
    hasBorders,
    symbols,
    compact: world.meta.legend !== 'full',
  });
  if (block) {
    const at = cheapest(block.w, block.h, spots(W, H, block.w, block.h, true));
    layout.reserveFurniture('legend', at.box);
    taken.push(at.box);
    legendSvg = block.draw(at.x, at.y, theme);
  }

  // title: a top corner (or the top centre)
  let titleSvg = '';
  if (world.meta.title) {
    const tw = titleWidth(world.meta),
      th = world.meta.subtitle ? 3.8 : 2.4;
    const top = spots(W, H, tw + 0.6, th, true);
    const at = cheapest(tw + 0.6, th, { tl: top.tl, tr: top.tr, tc: top.tc }) ?? {
      x: top.tl[0],
      y: top.tl[1],
      box: { x0: top.tl[0], y0: top.tl[1], x1: top.tl[0] + tw, y1: top.tl[1] + th },
    };
    layout.reserveFurniture('title', at.box);
    taken.push(at.box);
    titleSvg = title(world.meta, at.x + 0.3, at.y + 1.6 + 0.2, theme);
  }

  // compass: any corner left, or beside the legend or title
  const cw = 5.2,
    ch = 5.8;
  const corners = spots(W, H, cw, ch, false);
  const near = {};
  for (const [i, b] of taken.entries()) {
    near[`l${i}`] = [b.x0 - cw - 0.4, Math.min(H - ch - MARGIN, Math.max(MARGIN, b.y0))];
    near[`r${i}`] = [b.x1 + 0.4, Math.min(H - ch - MARGIN, Math.max(MARGIN, b.y0))];
  }
  const inFrame = Object.fromEntries(
    Object.entries({ ...corners, ...near }).filter(
      ([, [x, y]]) => x >= MARGIN - 0.01 && x + cw <= W - MARGIN + 0.01 && y + ch <= H,
    ),
  );
  const at = cheapest(cw, ch, inFrame, 0) ?? { x: corners.tr[0], y: corners.tr[1] };
  const box = { x0: at.x, y0: at.y, x1: at.x + cw, y1: at.y + ch };
  layout.reserveFurniture('compass', box);
  const compassSvg = compass(at.x + cw / 2, at.y + 3.4, theme);
  taken.push(box);

  // scale bar: only when the world says how wide the map is
  let scaleSvg = '';
  const bar = scaleBar(world.meta.widthKm, W);
  if (bar) {
    const bottom = spots(W, H, bar.w, bar.h, true);
    const at = cheapest(bar.w, bar.h, { bl: bottom.bl, br: bottom.br, bc: bottom.bc });
    if (at) {
      layout.reserveFurniture('scale', at.box);
      scaleSvg = bar.draw(at.x, at.y);
    }
  }

  return { legendSvg, titleSvg, compassSvg, scaleSvg };
}

/**
 * A scale bar in kilometres for a map `widthKm` wide: a round length near an eighth of the map,
 * in four segments, dark and light in turn, with 0, the half and the whole length written above.
 * @returns {{ w: number, h: number, draw: (x: number, y: number) => string } | null}
 */
export function scaleBar(widthKm, W) {
  if (!(widthKm > 0)) return null;
  const perUnit = widthKm / W,
    target = (W / 8) * perUnit,
    p = 10 ** Math.floor(Math.log10(target));
  const km = [1, 2, 5, 10]
    .map(k => k * p)
    .reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
  const len = km / perUnit,
    h = 2.1;
  const fmt = v => `${Math.round(v).toLocaleString('en-US').replace(/,/g, '\u2009')}`;
  const draw = (x, y) => {
    const by = y + 1.3,
      seg = len / 4;
    let s = '';
    for (let k = 0; k < 4; k++)
      s += `<rect x="${f2(x + 0.3 + k * seg)}" y="${f2(by)}" width="${f2(seg)}" height="0.32" fill="${k % 2 ? '#f4efe2' : '#2b2418'}" stroke="#2b2418" stroke-width="0.05"/>`;
    const label = (dx, text, anchor = 'middle') =>
      `<text x="${f2(x + 0.3 + dx)}" y="${f2(by - 0.3)}" text-anchor="${anchor}" font-family="${SANS}" font-size="0.62" font-weight="600" fill="#1E1E1E" stroke="#f4efe2" stroke-width="0.18" paint-order="stroke">${text}</text>`;
    return `<g id="scale-bar">${s}${label(0, '0')}${label(len / 2, fmt(km / 2))}${label(len, `${fmt(km)} km`)}</g>`;
  };
  return { w: len + 2.4, h, draw };
}

/** Legend rows are generated from what the map actually contains. */
function legendRows(world, { t, hasBorders, symbols = false }) {
  const rows = [];
  if (world.cities.some(c => c.capital))
    rows.push([t('capital'), (x, y) => citySymbol(x, y, true, 0.9)]);
  if (world.cities.some(c => !c.capital))
    rows.push([t('city'), (x, y) => citySymbol(x, y, false, 0.9)]);
  if (hasBorders)
    rows.push([
      t('border'),
      (x, y) =>
        `<line x1="${x - 0.6}" y1="${y}" x2="${x + 0.6}" y2="${y}" stroke="#2A2A2A" stroke-width="0.17" stroke-dasharray="0.35 0.22"/>`,
    ]);
  const statuses = [
    ...new Set(world.nations.map(n => n.status).filter(s => s && s !== 'sovereign')),
  ];
  for (const status of statuses)
    rows.push([
      t(status),
      (x, y) =>
        `<rect x="${x - 0.55}" y="${y - 0.4}" width="1.1" height="0.8" fill="#888" fill-opacity="0.35" stroke="#6a6a6a" stroke-width="0.05"/><rect x="${x - 0.55}" y="${y - 0.4}" width="1.1" height="0.8" fill="url(#${hatchFor(status)})"/>`,
    ]);
  const routeKinds = new Set(
    world.routes
      .filter(r => r.path?.length >= 2)
      .map(r => (ROUTE_KINDS.includes(r.kind) ? r.kind : 'road')),
  );
  for (const kind of ROUTE_KINDS.filter(k => routeKinds.has(k)))
    rows.push([
      t(kind === 'sea' ? 'seaRoute' : kind),
      (x, y) =>
        // sea lanes are pale lines meant for dark water: show them on a sea-coloured swatch
        (kind === 'sea'
          ? `<rect x="${x - 0.75}" y="${y - 0.32}" width="1.5" height="0.64" rx="0.1" fill="#2f5d7c"/>`
          : kind === 'river'
            ? `<path d="M${x - 0.6},${y} h1.2" stroke="#5d8fb0" stroke-width="0.28" stroke-linecap="round"/>`
            : '') + routeStroke(kind, `${x - 0.6},${y} ${x + 0.6},${y}`),
    ]);
  const landmarkKinds = new Set(
    world.landmarks.map(l => (LANDMARK_KINDS.includes(l.kind) ? l.kind : 'other')),
  );
  for (const kind of LANDMARK_KINDS.filter(k => landmarkKinds.has(k)))
    rows.push([t(kind), (x, y) => landmarkSymbol(kind, x, y, 1.1)]);
  // sea features, each on a small swatch of sea
  const seaKinds = new Set(world.seaFeatures.map(s => s.type));
  const swatch = (x, y) =>
    `<rect x="${x - 0.75}" y="${y - 0.38}" width="1.5" height="0.76" rx="0.1" fill="#2f5d7c"/>`;
  const sample = {
    reef: (x, y) => ({
      type: 'reef',
      polygons: [
        [
          [x - 0.7, y - 0.18],
          [x + 0.7, y - 0.3],
          [x + 0.7, y + 0.2],
          [x - 0.7, y + 0.3],
        ],
      ],
    }),
    shoal: (x, y) => ({
      type: 'shoal',
      polygons: [
        [
          [x - 0.55, y],
          [x - 0.2, y - 0.3],
          [x + 0.45, y - 0.22],
          [x + 0.6, y + 0.1],
          [x, y + 0.32],
        ],
      ],
    }),
    current: (x, y) => ({
      type: 'current',
      width: 1,
      path: [
        [x - 0.7, y + 0.1],
        [x, y - 0.1],
        [x + 0.7, y + 0.05],
      ],
    }),
    trench: (x, y) => ({
      type: 'trench',
      width: 0.5,
      path: [
        [x - 0.6, y],
        [x + 0.6, y],
      ],
    }),
  };
  for (const kind of SEA_FEATURE_KINDS.filter(k => seaKinds.has(k))) {
    if (kind !== 'current') {
      rows.push([t(kind), (x, y) => swatch(x, y) + seaFeatureSymbol(sample[kind](x, y), 0.6)]);
      continue;
    }
    // warm and cold currents get their own rows (red and blue arrows)
    const temps = new Set(
      world.seaFeatures.filter(s => s.type === 'current').map(s => s.temperature),
    );
    for (const [temperature, key] of [
      ['warm', 'currentWarm'],
      ['cold', 'currentCold'],
      [undefined, 'current'],
    ])
      if (temps.has(temperature))
        rows.push([
          t(key),
          (x, y) => swatch(x, y) + seaFeatureSymbol({ ...sample.current(x, y), temperature }, 0.6),
        ]);
  }
  if (world.passes.length) rows.push([t('pass'), (x, y) => passSymbol(x, y, 0.7)]);
  if (symbols && world.mountains.some(m => m.kind === 'escarpment'))
    rows.push([
      t('escarpment'),
      (x, y) =>
        escarpmentSvg({
          meta: { seed: 1 },
          mountains: [
            {
              kind: 'escarpment',
              face: 's',
              width: 0.6,
              path: [
                [+x - 0.8, +y - 0.15],
                [+x + 0.8, +y - 0.15],
              ],
            },
          ],
        }).replace(' clip-path="url(#landclip)"', ''),
    ]);
  if (
    ['cities', 'landmarks', 'routes', 'regions'].some(k => world[k].some(x => x.proposal === true))
  )
    rows.push([
      t('proposal'),
      (x, y) =>
        `<text x="${f2(x)}" y="${f2(+y + 0.45)}" text-anchor="middle" font-family="${SERIF}" font-size="1.3" font-weight="700" fill="#1E1E1E">*</text>`,
    ]);
  if (world.volcanoes.length)
    rows.push([
      t('volcano'),
      symbols
        ? (x, y) => mountainSvg({ kind: 'volcano', x, y: y + 0.4, h: 0.9, seed: 0.5 }, 'map')
        : (x, y) => volcanoSymbol(x, y, 0.7),
    ]);
  return rows;
}

/** Legend layout: compact (the default) or full (`meta.legend: "full"`, the larger 0.1 layout). */
const LEGEND_TYPE = {
  compact: {
    font: 0.7,
    row: 1.05,
    head: 1.55,
    headFont: 0.85,
    symbol: 2.3,
    minColumn: 0,
    perColumn: 6,
  },
  full: {
    font: 0.82,
    row: 1.35,
    head: 1.9,
    headFont: 1.0,
    symbol: 2.6,
    minColumn: 12,
    perColumn: 8,
  },
};

/**
 * The legend as a block: its size and a function that draws it at a top-left corner. Rows are spread
 * over as many columns as keep each column at most `perColumn` rows (3 at most), so a long legend
 * grows sideways along the frame instead of up into the map.
 * @returns {{ w: number, h: number, draw: (x: number, y: number, theme: object) => string } | null}
 */
export function legendBlock(world, { t, hasBorders, symbols = false, compact = true }) {
  const rows = legendRows(world, { t, hasBorders, symbols });
  if (!rows.length) return null;
  const L = compact ? LEGEND_TYPE.compact : LEGEND_TYPE.full;
  const columns = Math.min(3, Math.ceil(rows.length / L.perColumn)),
    perColumn = Math.ceil(rows.length / columns),
    columnWidth = Math.max(
      L.minColumn,
      ...rows.map(r => L.symbol + 0.4 + textWidth(r[0], L.font, 0, 0.5)),
    ),
    w = Math.max(columns * columnWidth, textWidth(t('legend'), L.headFont, 0.12, 0.62) + 2),
    h = L.head + perColumn * L.row + 0.2;
  const draw = (x, y, theme) => {
    const body = rows
      .map(([label, symbol], i) => {
        const left = x + Math.floor(i / perColumn) * columnWidth,
          cy = y + L.head + 0.45 + (i % perColumn) * L.row;
        return `${symbol(f2(left + L.symbol / 2), f2(cy))}<text x="${f2(left + L.symbol)}" y="${f2(cy)}" dominant-baseline="middle" font-family="${SANS}" font-size="${L.font}" font-weight="600" fill="#1E1E1E">${esc(label)}</text>`;
      })
      .join('\n');
    return `<g id="legend"><rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" rx="0.25" fill="${theme.panel}" fill-opacity="0.9" stroke="#3A3A3A" stroke-width="0.08"/>
<text x="${f2(x + w / 2)}" y="${f2(y + L.head * 0.62)}" text-anchor="middle" font-family="${SERIF}" font-size="${L.headFont}" font-weight="700" fill="#2B2B2B" letter-spacing="0.12">${esc(t('legend').toUpperCase())}</text>
${body}</g>`;
  };
  return { w, h, draw };
}

/** The compass rose centred on cx, cy (its box is about 5.2 x 5.8 units, the N above). */
export function compass(cx, cy, theme) {
  const R = 1.6;
  const ink = theme.panel;
  return `<g id="compass" filter="url(#shadow)"><circle cx="${f2(cx)}" cy="${f2(cy)}" r="${f2(R * 0.62)}" fill="none" stroke="${ink}" stroke-width="0.08" opacity="0.85"/>
<polygon points="${f2(cx)},${f2(cy - R)} ${f2(cx + R * 0.2)},${f2(cy)} ${f2(cx)},${f2(cy + R * 0.12)} ${f2(cx - R * 0.2)},${f2(cy)}" fill="${ink}"/>
<polygon points="${f2(cx)},${f2(cy + R * 0.75)} ${f2(cx + R * 0.16)},${f2(cy)} ${f2(cx)},${f2(cy + R * 0.12)} ${f2(cx - R * 0.16)},${f2(cy)}" fill="${ink}" opacity="0.45"/>
<polygon points="${f2(cx - R * 0.7)},${f2(cy)} ${f2(cx)},${f2(cy - R * 0.1)} ${f2(cx + R * 0.7)},${f2(cy)} ${f2(cx)},${f2(cy + R * 0.1)}" fill="${ink}" opacity="0.45"/>
<text x="${f2(cx)}" y="${f2(cy - R * 1.22)}" text-anchor="middle" dominant-baseline="middle" font-family="${SERIF}" font-size="1.1" font-weight="700" fill="${ink}">N</text></g>`;
}

const titleWidth = meta =>
  Math.max(textWidth(meta.title, 1.45, 0.2), textWidth(meta.subtitle || '', 1.05, 0.12));

/** The title (and subtitle) with its first baseline at x, y. */
export function title(meta, x, y, theme) {
  const subtitle = meta.subtitle
    ? `<text x="${f2(x)}" y="${f2(y + 1.55)}" font-family="${SERIF}" font-size="1.05" font-style="italic" font-weight="500" fill="${theme.panel}" letter-spacing="0.12">${esc(meta.subtitle)}</text>`
    : '';
  return `<g id="title" filter="url(#shadow)"><text x="${f2(x)}" y="${f2(y)}" font-family="${SERIF}" font-size="1.45" font-weight="700" fill="${theme.panel}" letter-spacing="0.2">${esc(meta.title)}</text>${subtitle}</g>`;
}
