import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { validateWorld } from '../src/analysis/validate.mjs';
import { distToPolyline, pointInPoly } from '../src/core/geometry.mjs';

// a wide lowland continent with one long river, in the tropics (latitude 8-20)
const world = (climate, extra = {}) => ({
  meta: { aspect: '16:9', seed: 6 },
  terrain: {
    masses: [
      {
        id: 'main',
        spine: [
          [12, 28],
          [50, 26],
          [88, 29],
        ],
        width: 34,
        rough: 0.3,
        beyondFrame: true,
      },
    ],
    rivers: [{ name: 'Long', source: [14, 28], via: [[50, 34]], mouth: [97, 29], major: true }],
    climate,
    ...extra,
  },
});

test('rivers pass through their via points, in order', () => {
  const { world: w } = generateTerrain(world({ latTop: 20, latBottom: 8 }));
  const long = w.rivers.find(r => r.name === 'Long');
  assert.ok(distToPolyline([50, 34], long.path) < 1.2, 'passes the via point');
});

test('drainage: unnamed streams feed the rivers, and wet land gets more of them than dry land', () => {
  const wet = generateTerrain(world({ latTop: 12, latBottom: 2 })).world;
  const dry = generateTerrain(world({ latTop: 30, latBottom: 20 })).world;
  const streams = w => w.rivers.filter(r => r.stream);
  assert.ok(streams(wet).length >= 6, `${streams(wet).length} streams in the wet tropics`);
  assert.ok(streams(wet).length > streams(dry).length * 1.5, 'fewer streams where it is dry');
  assert.ok(streams(wet).every(r => r.name === '' && r.path.length > 2));
  assert.deepEqual(validateWorld(wet).errors, []); // every stream ends on water or a river
  const none = generateTerrain(world({ latTop: 12, latBottom: 2 }, { drainage: false })).world;
  assert.equal(streams(none).length, 0);
});

test('gallery forest: in a savanna, the forest follows the rivers', () => {
  const { world: w } = generateTerrain(world({ latTop: 20, latBottom: 8 }));
  const forest = w.biomes.filter(b => b.type === 'tropical_forest');
  const savanna = w.biomes.filter(b => b.type === 'savanna');
  assert.ok(savanna.length, 'the climate gives a savanna');
  const long = w.rivers.find(r => r.name === 'Long').path;
  // sample points along the river (on the bank) and far from any river
  const along = long.filter((_, i) => i % 10 === 5);
  const banks = along.filter(p => forest.some(b => pointInPoly(p, b.polygon))).length;
  assert.ok(banks / along.length > 0.6, `${banks}/${along.length} bank samples in forest`);
  const rivers = w.rivers.map(r => r.path);
  const farFromWater = [];
  for (let x = 15; x < 85; x += 2)
    for (let y = 14; y < 42; y += 2)
      if (rivers.every(p => distToPolyline([x, y], p) > 4)) farFromWater.push([x, y]);
  const dryForest = farFromWater.filter(p => forest.some(b => pointInPoly(p, b.polygon))).length;
  assert.ok(dryForest / farFromWater.length < banks / along.length - 0.3);
});
