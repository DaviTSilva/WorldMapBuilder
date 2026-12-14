import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { marchingSquares, simplifyRing } from '../src/core/contour.mjs';
import { importBase } from '../src/analysis/base-image.mjs';
import { svgToPngBuffer } from '../src/render/raster.mjs';
import { polyArea } from '../src/core/geometry.mjs';
import { validateWorld } from '../src/analysis/validate.mjs';

test('marching squares outlines a block of land cells, on the frame where it reaches the edge', () => {
  // 4 x 3 grid, land in the two left columns (touching the left, top and bottom edges)
  const mask = Uint8Array.from([1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0]);
  const [ring, ...rest] = marchingSquares(mask, 4, 3, 1);
  assert.equal(rest.length, 0);
  const simple = simplifyRing(ring, 0.01);
  assert.equal(polyArea(simple), 5.5); // 2 x 3 cells, minus the four chamfered corners (1/8 each)
  assert.ok(simple.every(([x, y]) => x >= 0 && x <= 2 && y >= 0 && y <= 3));
  assert.ok(simple.some(([x]) => x === 0) && simple.some(([, y]) => y === 3));
});

test('import-base reads the coast and the islands from a painted image', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wmb-base-'));
  const image = join(dir, 'base.png');
  // 16:9 "painting": teal sea, a green continent running off the left edge, one small brown island
  writeFileSync(
    image,
    svgToPngBuffer(
      `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360">
        <rect width="640" height="360" fill="#2a6f8e"/>
        <path d="M0,40 C120,20 260,90 300,180 C330,260 200,330 0,320 Z" fill="#6f8b3a"/>
        <ellipse cx="500" cy="120" rx="12" ry="5" fill="#a07848"/>
      </svg>`,
    ),
  );
  const world = {
    meta: { aspect: '16:9' },
    land: [
      {
        id: 'west',
        name: 'The West',
        polygon: [
          [1, 10],
          [40, 30],
          [1, 50],
        ],
      },
    ],
    islands: [{ x: 70, y: 30, r: 2 }],
  };
  const { world: next, landmasses, islands } = importBase(world, image, { columns: 400 });
  assert.equal(landmasses, 1);
  assert.equal(islands, 1);
  assert.equal(next.islands.length, 0); // discs are gone: islands are polygons now
  const [continent, island] = next.land;
  assert.equal(continent.name, 'The West'); // name kept from the landmass it replaces
  assert.ok(
    continent.polygon.some(([x]) => x === 0),
    'continent reaches the left frame',
  );
  const expected = Math.PI * 12 * 5 * (100 / 640) ** 2;
  assert.ok(Math.abs(polyArea(island.polygon) - expected) < expected * 0.2);
  assert.equal(validateWorld(next).errors.filter(e => /self-intersect|crosses/.test(e)).length, 0);
});
