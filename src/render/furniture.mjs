// Map furniture: title, legend and compass rose.
// They are placed first, each in the corner with the least land under it, so they never cover the
// interesting part of the map; their boxes are reserved before any label is placed.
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

const CORNER_W = 18,
  CORNER_H = 10,
  MARGIN = 1.2;

/** Assigns corners (tl/tr/bl/br) to the title, legend and compass, emptiest corner first. */
export function chooseCorners(width, height, landTest) {
  const corners = {
    tl: [MARGIN, MARGIN],
    tr: [width - CORNER_W - MARGIN, MARGIN],
    bl: [MARGIN, height - CORNER_H - MARGIN],
    br: [width - CORNER_W - MARGIN, height - CORNER_H - MARGIN],
  };
  const landFraction = key => {
    const [x, y] = corners[key];
    let onLand = 0,
      samples = 0;
    for (let yy = y; yy <= y + CORNER_H; yy += 1)
      for (let xx = x; xx <= x + CORNER_W; xx += 1.5) {
        samples++;
        if (landTest.inLand([xx, yy])) onLand++;
      }
    return onLand / samples;
  };
  const pool = Object.keys(corners).sort((a, b) => landFraction(a) - landFraction(b));
  const take = preferred => {
    const key = pool.find(c => preferred.includes(c)) || pool[0];
    pool.splice(pool.indexOf(key), 1);
    return key;
  };
  return {
    title: take(['tl', 'tr']),
    legend: take(['bl', 'br']),
    compass: take(['tr', 'tl', 'br', 'bl']),
  };
}

/** Legend rows are generated from what the map actually contains. */
export function legend(layout, world, { corner, theme, t, hasBorders }) {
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
  if (world.volcanoes.length) rows.push([t('volcano'), (x, y) => volcanoSymbol(x, y, 0.7)]);
  if (!rows.length) return '';

  // a long legend is laid out in two columns so it does not cover half the map's height
  const columns = rows.length > 8 ? 2 : 1,
    perColumn = Math.ceil(rows.length / columns),
    rowHeight = 1.35,
    columnWidth = Math.max(12, ...rows.map(r => 2.9 + textWidth(r[0], 0.82, 0, 0.5))),
    w = columns * columnWidth,
    h = 1.9 + perColumn * rowHeight;
  const x = corner.endsWith('r') ? layout.width - w - MARGIN : MARGIN,
    y = corner.startsWith('b') ? layout.height - h - MARGIN : MARGIN;
  layout.reserve({ x0: x - 0.3, y0: y - 0.3, x1: x + w + 0.3, y1: y + h + 0.3 });

  const body = rows
    .map(([label, symbol], i) => {
      const left = x + Math.floor(i / perColumn) * columnWidth,
        cy = y + 2.4 + (i % perColumn) * rowHeight;
      return `${symbol(f2(left + 1.3), f2(cy))}<text x="${f2(left + 2.6)}" y="${f2(cy)}" dominant-baseline="middle" font-family="${SANS}" font-size="0.82" font-weight="600" fill="#1E1E1E">${esc(label)}</text>`;
    })
    .join('\n');
  return `<g id="legend"><rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" rx="0.25" fill="${theme.panel}" fill-opacity="0.9" stroke="#3A3A3A" stroke-width="0.08"/>
<text x="${f2(x + w / 2)}" y="${f2(y + 1.15)}" text-anchor="middle" font-family="${SERIF}" font-size="1.0" font-weight="700" fill="#2B2B2B" letter-spacing="0.12">${esc(t('legend').toUpperCase())}</text>
${body}</g>`;
}

export function compass(layout, { corner, theme }) {
  const R = 1.6,
    cx = corner.endsWith('r') ? layout.width - R - 3 : MARGIN + R + 2.5,
    cy = corner.startsWith('t') ? MARGIN + R + 2.5 : layout.height - R - 3;
  layout.reserve({ x0: cx - 2.6, y0: cy - 3.4, x1: cx + 2.6, y1: cy + 2.4 });
  const ink = theme.panel;
  return `<g id="compass" filter="url(#shadow)"><circle cx="${f2(cx)}" cy="${f2(cy)}" r="${f2(R * 0.62)}" fill="none" stroke="${ink}" stroke-width="0.08" opacity="0.85"/>
<polygon points="${f2(cx)},${f2(cy - R)} ${f2(cx + R * 0.2)},${f2(cy)} ${f2(cx)},${f2(cy + R * 0.12)} ${f2(cx - R * 0.2)},${f2(cy)}" fill="${ink}"/>
<polygon points="${f2(cx)},${f2(cy + R * 0.75)} ${f2(cx + R * 0.16)},${f2(cy)} ${f2(cx)},${f2(cy + R * 0.12)} ${f2(cx - R * 0.16)},${f2(cy)}" fill="${ink}" opacity="0.45"/>
<polygon points="${f2(cx - R * 0.7)},${f2(cy)} ${f2(cx)},${f2(cy - R * 0.1)} ${f2(cx + R * 0.7)},${f2(cy)} ${f2(cx)},${f2(cy + R * 0.1)}" fill="${ink}" opacity="0.45"/>
<text x="${f2(cx)}" y="${f2(cy - R * 1.22)}" text-anchor="middle" dominant-baseline="middle" font-family="${SERIF}" font-size="1.1" font-weight="700" fill="${ink}">N</text></g>`;
}

export function title(layout, meta, { corner, theme }) {
  if (!meta.title) return '';
  const width = Math.max(
    textWidth(meta.title, 1.45, 0.2),
    textWidth(meta.subtitle || '', 1.05, 0.12),
  );
  const x = corner.endsWith('r') ? layout.width - MARGIN - width - 0.6 : MARGIN + 0.6,
    y = MARGIN + 1.6;
  layout.reserve({
    x0: x - 0.3,
    y0: y - 1.8,
    x1: x + width + 0.3,
    y1: y + (meta.subtitle ? 2.0 : 0.6),
  });
  const subtitle = meta.subtitle
    ? `<text x="${f2(x)}" y="${f2(y + 1.55)}" font-family="${SERIF}" font-size="1.05" font-style="italic" font-weight="500" fill="${theme.panel}" letter-spacing="0.12">${esc(meta.subtitle)}</text>`
    : '';
  return `<g id="title" filter="url(#shadow)"><text x="${f2(x)}" y="${f2(y)}" font-family="${SERIF}" font-size="1.45" font-weight="700" fill="${theme.panel}" letter-spacing="0.2">${esc(meta.title)}</text>${subtitle}</g>`;
}
