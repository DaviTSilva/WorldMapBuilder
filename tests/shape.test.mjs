import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shapeReport,
  circularity,
  coastChains,
  longestStraightRun,
  isRectangular,
} from '../src/analysis/shape.mjs';
import { resample } from '../src/core/geometry.mjs';

const circle = (cx, cy, r, n = 48) =>
  [...Array(n).keys()].map(i => [
    cx + r * Math.cos((2 * Math.PI * i) / n),
    cy + r * Math.sin((2 * Math.PI * i) / n),
  ]);

test('circularity tells a disc from an elongated island', () => {
  assert.ok(circularity(circle(50, 20, 3)) > 0.98);
  const sliver = [
    [40, 20],
    [46, 18.5],
    [52, 19.5],
    [55, 21],
    [49, 22],
    [43, 21.6],
  ];
  assert.ok(circularity(sliver) < 0.6);
});

test('edges on the map frame are not coast', () => {
  const F = { W: 100, H: 56.25 };
  // land running off the top of the map: the top edge is the frame, the rest is coast
  const chains = coastChains(
    [
      [20, 0],
      [80, 0],
      [70, 20],
      [30, 20],
    ],
    F,
  );
  assert.equal(chains.length, 1);
  assert.deepEqual(chains[0], [
    [80, 0],
    [70, 20],
    [30, 20],
    [20, 0],
  ]);
});

test('a ruler-straight coast is measured, a wiggly one is not', () => {
  const straight = resample(
    [
      [0, 0],
      [12, 0],
    ],
    0.5,
  );
  assert.ok(Math.abs(longestStraightRun(straight).length - 12) < 0.01);
  const wiggly = resample(
    [...Array(25).keys()].map(i => [i * 0.5, Math.sin(i * 1.3)]),
    0.5,
  );
  assert.ok(longestStraightRun(wiggly).length < 3);
});

test('axis-aligned boxes are rectangular biomes, organic shapes are not', () => {
  assert.ok(
    isRectangular([
      [10, 10],
      [30, 10],
      [30, 20],
      [10, 20],
    ]),
  );
  assert.ok(!isRectangular(circle(20, 15, 6)));
});

test('the shape report flags disc islands, straight rivers and rectangles, and measures canopy', () => {
  const world = {
    meta: { aspect: '16:9' },
    land: [
      {
        id: 'a',
        name: 'A',
        polygon: [
          [10, 10],
          [90, 10],
          [90, 45],
          [10, 45],
        ],
      },
    ],
    islands: [{ x: 95, y: 50, r: 1, name: 'Dot' }],
    rivers: [
      {
        name: 'Ruler',
        path: [
          [20, 20],
          [40, 20],
          [60, 20],
          [90.5, 20],
        ],
      },
    ],
    biomes: [
      {
        type: 'tropical_forest',
        polygon: [
          [10, 10],
          [50, 10],
          [50, 45],
          [10, 45],
        ],
      },
    ],
  };
  const { metrics, warnings } = shapeReport(world);
  const by = id => metrics.find(m => m.id === id);
  assert.equal(by('islandCircularity').ok, false);
  assert.ok(parseInt(by('coastAxisShare').value) > 90);
  assert.equal(by('riverSinuosity').ok, false);
  assert.equal(by('rectangularBiomes').value, '1');
  assert.equal(by('canopyCover').ok, true); // the sketch draws a closed canopy
  assert.equal(by('delta').ok, null); // not measurable until the schema has typed features
  assert.ok(warnings.some(w => /perfect discs/.test(w)));
  assert.ok(warnings.some(w => /Ruler/.test(w)));
});

test('calibrated limits: islets under 2 u² are not measured; a coast with no axis bias passes', () => {
  // a round islet of ~0.8 u² next to an elongated island
  const ring = (cx, cy, rx, ry, n = 24) =>
    Array.from({ length: n }, (_, k) => [
      cx + rx * Math.cos((2 * Math.PI * k) / n),
      cy + ry * Math.sin((2 * Math.PI * k) / n),
    ]);
  const world = {
    meta: { aspect: '16:9' },
    land: [
      { id: 'islet', polygon: ring(20, 20, 0.5, 0.5) },
      { id: 'long', polygon: ring(50, 30, 6, 1.5) },
    ],
  };
  const by = (w, id) => shapeReport(w).metrics.find(m => m.id === id);
  assert.equal(by(world, 'islandCircularity').ok, true, by(world, 'islandCircularity').value);
  // a large round land (no island) has coast in every direction, with no axis bias
  const round = {
    meta: { aspect: '16:9' },
    land: [{ id: 'round', polygon: ring(50, 28, 7, 7, 96) }],
  };
  const hv = by(round, 'coastAxisShare');
  assert.ok(hv.ok, hv.value);
});
