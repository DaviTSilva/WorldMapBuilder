import { test } from 'node:test';
import assert from 'node:assert/strict';
import { regionMasks } from '../src/paint/regions.mjs';

const square = (x, y, s) => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

test('one mask per biome family large enough to matter', () => {
  const world = {
    meta: { aspect: '16:9' },
    land: [{ id: 'a', polygon: square(5, 5, 80) }],
    biomes: [
      { type: 'tropical_forest', polygon: square(10, 10, 20) },
      { type: 'desert', polygon: square(40, 10, 15) },
      { type: 'badlands', polygon: square(60, 10, 10) },
      { type: 'ice', polygon: square(70, 40, 1) }, // 1 u2: below the 1% floor
      { type: 'grassland', polygon: square(10, 35, 20) }, // no regional prompt for grassland
    ],
  };
  const masks = regionMasks(world);
  assert.deepEqual(
    masks.map(m => m.id),
    ['rainforest', 'desert'],
  );
  const desert = masks.find(m => m.id === 'desert');
  assert.equal((desert.svg.match(/<path /g) || []).length, 2, 'desert + badlands share one mask');
  assert.match(desert.svg, /fill="#000"/);
});
