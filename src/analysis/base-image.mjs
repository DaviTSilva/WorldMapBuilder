// `wmb import-base`: take the coastline from an image instead of asking a model to draw it.
//
// A language model is good at deciding *where* a peninsula goes and bad at drawing it as a vertex
// list. When a shape already exists (a painted base the user approved, a scan, a sketch), this reads
// the land/sea boundary from the image and writes it into world.json as land[] polygons; the model
// (or the user) then places nations, cities and rivers on top. The image covers the whole map frame.
//
//   image --resvg--> RGBA grid --colour rule--> water/land --majority--> sea = water connected to the
//   border --> land components (tiny ones dropped) --marching squares--> outlines --Chaikin + DP--> land[]
import { readFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { frameOf, normalize } from '../core/schema.mjs';
import { components, majority, marchingSquares, chaikin, simplifyRing } from '../core/contour.mjs';
import { polyArea, pointInPoly } from '../core/geometry.mjs';

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

/** Default water test: blue or teal pixels. Snow, sand, forest and rock fail it. */
export const isWater = (r, g, b) => b - r > 25 && b >= g - 12;

/**
 * Reads an image into an RGBA grid `columns` cells wide covering the map frame (resvg decodes PNG,
 * JPEG and WebP, and does the resampling, so no image library is needed).
 */
export function readImageGrid(file, F, columns) {
  const mime = MIME[extname(file).toLowerCase()];
  if (!mime) throw new Error(`Unsupported image type: ${file} (use PNG, JPEG or WebP)`);
  const rows = Math.round((columns * F.H) / F.W);
  const href = `data:${mime};base64,${readFileSync(file).toString('base64')}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${columns}" height="${rows}"><image width="${columns}" height="${rows}" preserveAspectRatio="none" xlink:href="${href}"/></svg>`;
  const image = new Resvg(svg, { fitTo: { mode: 'original' } }).render();
  return { w: image.width, h: image.height, data: image.pixels };
}

/**
 * Land/sea mask of an RGBA grid: water pixels connected to the border are sea, everything else
 * (including enclosed lakes, which world.json draws separately) is land.
 */
export function landMask({ w, h, data }, { water = isWater, smooth = 2 } = {}) {
  let wet = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++)
    wet[i] = water(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) ? 1 : 0;
  for (let k = 0; k < smooth; k++) wet = majority(wet, w, h);
  const { labels, touchesEdge } = components(wet, w, h, 1);
  const land = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) land[i] = wet[i] && touchesEdge[labels[i]] ? 0 : 1;
  return land;
}

/**
 * Coastline polygons (map units) from a land mask.
 * @returns {{ polygons: number[][][], dropped: number }} dropped = land specks under minArea
 */
export function coastFromMask(
  mask,
  w,
  h,
  F,
  { minArea = 0.08, tolerance = 0.06, field = null } = {},
) {
  const cell = F.W / w;
  // drop specks before tracing so they cannot merge into a coast
  const { labels, sizes } = components(mask, w, h, 1);
  const minCells = minArea / cell ** 2;
  const clean = new Uint8Array(w * h);
  let dropped = 0;
  sizes.forEach(s => s < minCells && dropped++);
  for (let i = 0; i < w * h; i++) clean[i] = mask[i] && sizes[labels[i]] >= minCells ? 1 : 0;

  const e = cell * 0.01;
  const onFrame = p => p[0] <= e || p[1] <= e || p[0] >= F.W - e || p[1] >= F.H - e;
  const polygons = marchingSquares(clean, w, h, cell, field)
    .map(ring => simplifyRing(chaikin(chaikin(ring, onFrame), onFrame), tolerance, onFrame))
    .map(ring => ring.map(([x, y]) => [round(x), round(y)]))
    .filter(ring => ring.length >= 3 && polyArea(ring) >= minArea)
    // marching squares also returns the outlines of lakes inside the land: keep outer rings only
    .filter((ring, _, all) => !all.some(other => other !== ring && contains(other, ring)));
  return { polygons, dropped };
}

const round = v => Math.round(v * 100) / 100;
const contains = (outer, inner) =>
  polyArea(outer) > polyArea(inner) && inner.every(p => pointInPoly(p, outer));

/**
 * Replaces a world's coastline with the one read from `image`. Islands become small land polygons,
 * landmasses keep the name of the old landmass whose first point they contain.
 * @returns {{ world: object, landmasses: number, islands: number, dropped: number }}
 */
export function importBase(world, image, { columns = 800, minArea, tolerance, water } = {}) {
  const w = normalize(world);
  const F = frameOf(w);
  const grid = readImageGrid(image, F, columns);
  const mask = landMask(grid, { water });
  const { polygons, dropped } = coastFromMask(mask, grid.w, grid.h, F, { minArea, tolerance });
  if (!polygons.length) throw new Error(`No land found in ${image}: is the sea blue?`);
  polygons.sort((a, b) => polyArea(b) - polyArea(a));
  const used = new Set();
  const land = polygons.map((polygon, i) => {
    const old = w.land.find(
      l => !used.has(l) && l.polygon?.length && pointInPoly(l.polygon[0], polygon),
    );
    if (old) used.add(old);
    const big = polyArea(polygon) >= 5;
    return {
      id: old?.id ?? `${big ? 'land' : 'island'}-${i + 1}`,
      name: old?.name ?? (big ? `Land ${i + 1}` : ''),
      polygon,
      roughness: 0.06, // the traced coast already has its detail: only a little extra texture
    };
  });
  const islands = land.filter(l => polyArea(l.polygon) < 5).length;
  const next = {
    ...world,
    land,
    islands: [],
    meta: {
      ...world.meta,
      base: { image: 'base/' + 'base' + extname(image).toLowerCase(), columns },
    },
  };
  return { world: next, landmasses: land.length - islands, islands, dropped };
}

/** Keeps a copy of the base image in the project, next to world.json. */
export function storeBase(project, image) {
  const dir = project.file('base');
  mkdirSync(dir, { recursive: true });
  const target = resolve(dir, 'base' + extname(image).toLowerCase());
  copyFileSync(image, target);
  return target;
}
