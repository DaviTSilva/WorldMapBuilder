// world.json -> the two images the painter is conditioned on:
//
//   sketch.png  colour layout used as the img2img start image: sea, coast halo, biomes and rocky
//               bands under the ranges, multiplied by a synthetic hillshade
//               (render/relief.mjs). Texture only: rivers, lakes and the map symbols are drawn crisp by
//               the final map's vector layer (render/symbols.mjs), so the painting never holds a
//               second, misaligned copy of them. `symbols: true` paints them as well.
//   guide.png   white-on-black line art for ControlNet: the coast (plus rivers, lakes and the symbols
//               as ink lines with `symbols: true`)
//   depth.png   greyscale height for a second ControlNet in depth mode: where the mountains are and
//               their form (spurs, valleys, foothills), without dictating how to draw them
//   regions/    one soft mask per biome family (rainforest, desert, ice...) and regions.json with the
//               prompt for each: the painter conditions each area on its own text (paint/regions.mjs)
//
// Everything is deterministic for a given world (seeded noise), so re-running never shifts the map.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { frameOf, normalize, seedOf, BIOMES, LAND_BASE } from '../core/schema.mjs';
import {
  roughen,
  rng,
  resample,
  smoothPathD,
  polyD,
  pointInPoly,
  bounds,
  warpPolygon,
} from '../core/geometry.mjs';
import { svgToPng, svgToPixels, encodePng } from './raster.mjs';
import { f2, softTrench } from './svg.mjs';
import { heightField, applyHillshade, depthPixels } from './relief.mjs';
import { regionMasks } from '../paint/regions.mjs';
import { symbolsSvg } from './symbols.mjs';

const SEA = '#2d5b7e';
const WATER = '#3b78b0';
/** Salt-lake water: shallow and mineral, lighter and greener than fresh water. */
const SALT_WATER = '#4f97a8';

/**
 * Roughened coastlines (midpoint displacement) and island discs. Shared with the final composer so the
 * painted coast, the territory tint and the borders all clip to exactly the same outline.
 */
export function buildLand(world) {
  const w = normalize(world),
    frame = frameOf(w);
  const seed = seedOf(w);
  const polys = w.land.map((land, i) =>
    roughen(land.polygon, {
      levels: 4,
      amp: land.roughness ?? 0.22,
      seed: seed + i * 101,
      W: frame.W,
      H: frame.H,
    }),
  );
  return { polys, islands: w.islands, F: frame };
}

/** SVG shapes of all land (used as fill, outline and clip path). */
export function landClipInner(land) {
  return (
    land.polys.map(p => `<path d="${polyD(p)}"/>`).join('') +
    land.islands.map(i => `<circle cx="${i.x}" cy="${i.y}" r="${i.r ?? 0.5}"/>`).join('')
  );
}

/** Individual peaks scattered along each range (1-2 staggered rows), plus volcanoes; sorted back to front. */
function peaksOf(w) {
  const random = rng(seedOf(w) + 17);
  const peaks = [];
  for (const range of w.mountains) {
    if (range.kind === 'escarpment') continue; // a cliff, not peaks
    const width = range.width ?? 1.5,
      old = range.kind === 'old';
    const step = Math.max(0.8, width * 0.7);
    const points = resample(range.path, step);
    const rows = width > 1.1 ? 2 : 1;
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)],
        b = points[Math.min(points.length - 1, i + 1)];
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.hypot(dx, dy) || 1;
      for (let row = 0; row < rows; row++) {
        const offset = (row - (rows - 1) / 2) * width * 0.55 + (random() - 0.5) * width * 0.35;
        const h = width * (old ? 0.5 : 0.85) * (0.75 + random() * 0.5);
        peaks.push({
          x: p[0] - (dy / len) * offset + (random() - 0.5) * step * 0.5,
          y: p[1] + (dx / len) * offset,
          h,
          snow: !!range.snow && !old && random() > 0.25,
        });
      }
    });
  }
  for (const v of w.volcanoes) peaks.push({ x: v.x, y: v.y, h: 0.8, snow: false, volcano: true });
  return peaks.sort((a, b) => a.y - b.y);
}

/** Scales a #rrggbb colour's brightness by f. */
const shade = (hex, f) =>
  '#' +
  [1, 3, 5]
    .map(i =>
      Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * f)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

/**
 * Texture marks per biome type. Forests are drawn as a canopy: clusters of overlapping crowns on a
 * jittered grid, dense enough that the painter reads a closed forest rather than dots on grass
 * (`cover` ≈ share of the biome covered, `tone` = crown brightness relative to the biome colour).
 */
const TEXTURE = {
  tropical_forest: { kind: 'tree', cover: 0.97, tone: 0.55, spacing: 0.7 },
  boreal_forest: { kind: 'tree', cover: 0.75, tone: 0.7, spacing: 0.7 },
  temperate_forest: { kind: 'tree', cover: 0.7, tone: 0.72, spacing: 0.75 },
  wetland: { kind: 'tree', cover: 0.3, tone: 0.75, spacing: 0.9 },
  tundra: { kind: 'dot', cover: 0.25, tone: 0.85, spacing: 1.2 },
};

/**
 * Canopy and tundra marks as data (circle centres and radii), so the shape metrics can measure the
 * cover the painter will see. Wave and dune marks were tried once and got painted as writing.
 * @returns {{ biome: object, kind: 'tree'|'dot', tone: number, marks: {x:number,y:number,r:number}[] }[]}
 */
export function textureMarks(world) {
  const w = normalize(world);
  const random = rng(seedOf(w) + 91);
  const out = [];
  for (const biome of w.biomes) {
    const spec = TEXTURE[biome.type];
    if (!spec || !BIOMES[biome.type] || !Array.isArray(biome.polygon)) continue;
    const box = bounds(biome.polygon);
    const s = spec.spacing;
    const marks = [];
    for (let gy = box.y0; gy < box.y1; gy += s)
      for (let gx = box.x0; gx < box.x1; gx += s) {
        const x = gx + random() * s,
          y = gy + random() * s;
        if (random() > spec.cover || !pointInPoly([x, y], biome.polygon)) continue;
        if (spec.kind === 'dot') {
          marks.push({ x, y, r: 0.12 + random() * 0.08 });
          continue;
        }
        // a crown cluster: 3-4 overlapping crowns, so the canopy is lumpy rather than polka-dotted
        const crowns = 3 + (random() < 0.5 ? 1 : 0);
        for (let k = 0; k < crowns; k++)
          marks.push({
            x: x + (random() - 0.5) * s * 0.7,
            y: y + (random() - 0.5) * s * 0.7,
            r: s * (0.34 + random() * 0.18),
          });
      }
    out.push({ biome, kind: spec.kind, tone: spec.tone, marks });
  }
  return out;
}

function biomeTexture(w) {
  return textureMarks(w)
    .map(({ biome, tone, marks }) => {
      const fill = shade(BIOMES[biome.type], tone);
      const dots = marks
        .map(
          ({ x, y, r }) =>
            `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r.toFixed(2)}"/>`,
        )
        .join('');
      return `<g fill="${fill}" opacity="0.9">${dots}</g>`;
    })
    .join('');
}

/** A peak as a two-tone triangle (lit west face, shaded east face) or, for the guide, its outline. */
function peakSvg(peak, mode) {
  const { x, y, h } = peak,
    halfBase = h * 0.62;
  if (mode === 'guide')
    return `<polyline points="${x - halfBase},${y + h * 0.4} ${x},${y - h * 0.7} ${x + halfBase},${y + h * 0.4}"/>`;
  const west = `${x - halfBase},${y + h * 0.4} ${x},${y - h * 0.7} ${x},${y + h * 0.4}`;
  const east = `${x},${y - h * 0.7} ${x + halfBase},${y + h * 0.4} ${x},${y + h * 0.4}`;
  let svg = `<polygon points="${west}" fill="#bfa577"/><polygon points="${east}" fill="#6b5236"/>`;
  if (peak.snow)
    svg += `<polygon points="${x - halfBase * 0.32},${y - h * 0.22} ${x},${y - h * 0.7} ${x + halfBase * 0.32},${y - h * 0.22}" fill="#f5f8fa"/>`;
  if (peak.volcano) svg += `<circle cx="${x}" cy="${y - h * 0.7}" r="${h * 0.16}" fill="#c1432a"/>`;
  return svg;
}

const svgOpen = F =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${F.PW}" height="${F.PH}" viewBox="0 0 ${F.W} ${F.H}">`;

/**
 * The painter's start image. By default it carries texture only: biome colours, hillshade, rocky
 * bands under the ranges, and the coast. Rivers, lakes and the map symbols are drawn by
 * the final map's vector layer instead, so the painting never holds a second, misaligned copy of them.
 * `symbols: true` paints them too (for a map composed without the vector layer).
 */
export function sketchSvg(world, { symbols = false } = {}) {
  const w = normalize(world),
    land = buildLand(w),
    { F } = land;
  const landShapes = landClipInner(land);
  const ranges = w.mountains
    .map(
      m =>
        `<path d="${smoothPathD(m.path)}" fill="none" stroke="${m.kind === 'old' || m.kind === 'escarpment' ? '#8f8460' : '#7d6a4a'}" stroke-width="${(m.width ?? 1.5) * (m.kind === 'escarpment' ? 0.8 : 1.5)}" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/>`,
    )
    .join('');
  // biome edges are domain-warped so straight or rectangular outlines never reach the painter
  const biomes = w.biomes
    .filter(b => Array.isArray(b.polygon) && b.polygon.length >= 3)
    .map(
      (b, i) =>
        `<path d="${polyD(warpPolygon(b.polygon, { amp: 1.1, scale: 4, seed: seedOf(w) + i }))}" fill="${BIOMES[b.type] || LAND_BASE}"/>`,
    )
    .join('');
  const hills = w.hills
    .map(
      h =>
        `<ellipse cx="${h.x}" cy="${h.y}" rx="${h.rx ?? 2}" ry="${h.ry ?? 2}" fill="#8a7a55" opacity="0.7"/>`,
    )
    .join('');
  const rivers = w.rivers
    .map(
      r =>
        `<path d="${smoothPathD(r.path)}" fill="none" stroke="${WATER}" stroke-width="${r.major ? 0.36 : r.stream ? 0.12 : 0.22}" stroke-linecap="round" stroke-linejoin="round"/>`,
    )
    .join('');
  const lakes = w.lakes
    .map(
      l =>
        // a salt lake is open water inside a white crust of salt flats, never a pale disc: painted
        // pale on pale desert, it would vanish
        (l.salt
          ? `<ellipse cx="${l.x}" cy="${l.y}" rx="${f2((l.rx ?? 1) + 0.45)}" ry="${f2((l.ry ?? 0.6) + 0.35)}" fill="#ece7dc"/>`
          : '') +
        `<ellipse cx="${l.x}" cy="${l.y}" rx="${l.rx ?? 1}" ry="${l.ry ?? 0.6}" fill="${l.salt ? SALT_WATER : WATER}" stroke="#25496b" stroke-width="0.08"/>`,
    )
    .join('');
  // reefs and shoals are pale shallow water, trenches dark deep water; currents are map symbols only
  const sea = w.seaFeatures
    .map(s => {
      if (s.polygons)
        return `<path d="${s.polygons.map(p => polyD(p)).join(' ')}" fill-rule="evenodd" fill="${s.type === 'reef' ? '#7fb8b4' : '#5f97b2'}"/>`;
      if (s.type === 'trench') return softTrench(s.path, s.width ?? 1.6, '#173a57', 0.16);
      return '';
    })
    .join('');
  // Blurred coast halos suggest shallow water; everything on land is clipped to the roughened coast.
  return `${svgOpen(F)}
<defs><clipPath id="land">${landShapes}</clipPath>
<filter id="b1" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="1.4"/></filter>
<filter id="b2"><feGaussianBlur stdDeviation="0.5"/></filter>
<filter id="b3"><feGaussianBlur stdDeviation="0.8"/></filter>
</defs>
<rect width="${F.W}" height="${F.H}" fill="${SEA}"/>
<g filter="url(#b1)" fill="none" stroke="#3b6d90" stroke-width="4" stroke-linejoin="round">${landShapes}</g>
<g filter="url(#b2)" fill="none" stroke="#4f86a8" stroke-width="1.2" stroke-linejoin="round">${landShapes}</g>
${sea ? `<g filter="url(#b3)">${sea}</g>\n` : ''}<g fill="${LAND_BASE}">${landShapes}</g>
<g clip-path="url(#land)">
  <g filter="url(#b3)">${biomes}</g>
  <g filter="url(#b2)">${hills}</g>
  ${symbols ? biomeTexture(w) : ''}
  <g filter="url(#b3)" opacity="0.6">${ranges}</g>
  ${symbols ? `${rivers}${lakes}\n  ${symbolsSvg(w, 'color')}` : ''}
</g>
${symbols ? `<g fill="none" stroke="#2b3a2a" stroke-width="0.12" stroke-linejoin="round">${landShapes}</g>\n` : ''}</svg>`;
}

/**
 * ControlNet line art. By default only the coast: the vector layer draws rivers, lakes and symbols.
 * `symbols: true` adds them as ink lines, for a painting that carries them itself.
 */
export function guideSvg(world, { lines = 0.17, peaks = false, symbols = false } = {}) {
  const w = normalize(world),
    land = buildLand(w),
    { F } = land;
  const landShapes = landClipInner(land);
  return `${svgOpen(F)}
<defs><clipPath id="land">${landShapes}</clipPath></defs>
<rect width="${F.W}" height="${F.H}" fill="#000"/>
<g fill="none" stroke="#fff" stroke-width="${lines * 1.5}" stroke-linejoin="round">${landShapes}</g>
<g clip-path="url(#land)" fill="none" stroke="#fff" stroke-width="${lines}" stroke-linejoin="round" stroke-linecap="round">
  ${
    peaks
      ? peaksOf(w)
          .map(p => peakSvg(p, 'guide'))
          .join('')
      : ''
  }
  ${symbols ? `<g stroke-width="${lines * 0.5}">${symbolsSvg(w, 'ink')}</g>` : ''}
  ${symbols ? w.rivers.map(r => `<path d="${smoothPathD(r.path)}" stroke-width="${lines * (r.stream ? 0.5 : 0.8)}"/>`).join('') : ''}
  ${symbols ? w.lakes.map(l => `<ellipse cx="${l.x}" cy="${l.y}" rx="${l.rx ?? 1}" ry="${l.ry ?? 0.6}"/>`).join('') : ''}
</g></svg>`;
}

/** White land on black: limits the hillshade to land. */
function landMaskSvg(world) {
  const land = buildLand(world);
  const { F } = land;
  return `${svgOpen(F)}<rect width="${F.W}" height="${F.H}" fill="#000"/><g fill="#fff">${landClipInner(land)}</g></svg>`;
}

/**
 * Writes sketch.svg, sketch.png (hill-shaded unless relief=false), guide.png, depth.png and regions/
 * into `dir`. `symbols: true` puts rivers, lakes and map symbols into the painting too.
 */
export function buildSketch(world, dir, { relief = true, symbols = false } = {}) {
  mkdirSync(dir, { recursive: true });
  const sketch = sketchSvg(world, { symbols });
  writeFileSync(resolve(dir, 'sketch.svg'), sketch);
  const mask = svgToPixels(landMaskSvg(world));
  const field = heightField(world);
  if (relief) {
    const image = svgToPixels(sketch);
    applyHillshade(image.data, mask.data, field);
    writeFileSync(resolve(dir, 'sketch.png'), encodePng(image.w, image.h, image.data));
  } else svgToPng(sketch, resolve(dir, 'sketch.png'));
  writeFileSync(
    resolve(dir, 'depth.png'),
    encodePng(field.PW, field.PH, depthPixels(world, field, mask.data)),
  );
  svgToPng(guideSvg(world, { symbols }), resolve(dir, 'guide.png'));
  const regionDir = resolve(dir, 'regions');
  mkdirSync(regionDir, { recursive: true });
  const regions = regionMasks(world).map(({ id, text, svg }) => {
    svgToPng(svg, resolve(regionDir, `${id}.png`));
    return { id, text, file: `${id}.png` };
  });
  writeFileSync(resolve(regionDir, 'regions.json'), JSON.stringify(regions, null, 2));
  return {
    sketch: resolve(dir, 'sketch.png'),
    guide: resolve(dir, 'guide.png'),
    depth: resolve(dir, 'depth.png'),
    regions: resolve(regionDir, 'regions.json'),
    svg: resolve(dir, 'sketch.svg'),
  };
}
