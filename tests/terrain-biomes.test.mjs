import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { climateField, classify, tempAt, windAt } from '../src/terrain/climate.mjs';
import { shapeReport } from '../src/analysis/shape.mjs';
import { validateWorld } from '../src/analysis/validate.mjs';
import { polyArea, pointInPoly } from '../src/core/geometry.mjs';

// one wide continent in the westerlies, cut north-south by a high range
const world = (extra = {}) => ({
  meta: { aspect: '16:9', seed: 3 },
  terrain: {
    masses: [
      {
        id: 'main',
        spine: [
          [32, 28],
          [84, 28],
        ],
        width: 30,
        rough: 0.3,
      },
    ],
    ranges: [
      {
        name: 'Wall',
        spine: [
          [34, 16],
          [34, 40],
        ],
        height: 1,
        width: 3,
      },
    ],
    climate: { latTop: 52, latBottom: 38 },
    ...extra,
  },
});

test('climate: belts, winds and the Whittaker table', () => {
  assert.ok(tempAt(0) > 25 && tempAt(70) < 0);
  assert.equal(windAt(10), -1); // trades blow west
  assert.equal(windAt(45), 1); // westerlies blow east
  assert.equal(classify(26, 0.9, 0.1), 'tropical_forest');
  assert.equal(classify(26, 0.1, 0.1), 'desert');
  assert.equal(classify(-10, 0.5, 0.1), 'ice');
  assert.equal(classify(10, 0.5, 3), 'highland');
});

test('climate: the lee of a range in the westerlies is drier (rain shadow)', () => {
  const { field } = generateTerrain(world());
  const F = { W: 100, H: 56.25 };
  const { rain } = climateField(field, world().terrain, F, 3);
  // the range is in the ridge field: it is what lifts the air (a shadowed variable once kept it at 0)
  assert.ok(Math.max(...field.ridge) > 0.5, `ridge max ${Math.max(...field.ridge)}`);
  const mean = (x0, x1) => {
    let s = 0,
      n = 0;
    for (let i = 0; i < field.w * field.h; i++) {
      const [x, y] = field.point(i);
      if (field.land[i] > 0 && x >= x0 && x < x1 && y > 18 && y < 38) [s, n] = [s + rain[i], n + 1];
    }
    return s / n;
  };
  const windward = mean(22, 31),
    lee = mean(37, 46);
  assert.ok(lee < windward * 0.8, `lee ${lee.toFixed(2)} vs windward ${windward.toFixed(2)}`);
});

test('biomes: generated, never rectangular, and a biome feature forces its type', () => {
  const at = [70, 28];
  const { world: w } = generateTerrain(
    world({ features: [{ type: 'biome', biome: 'farmland', at, size: 4 }] }),
  );
  assert.ok(w.biomes.length >= 3, `${w.biomes.length} biomes`);
  for (const b of w.biomes) assert.ok(polyArea(b.polygon) >= 1);
  assert.ok(w.biomes.some(b => b.type === 'farmland' && pointInPoly(at, b.polygon)));
  const r = shapeReport(w);
  assert.equal(r.metrics.find(m => m.id === 'rectangularBiomes').value, '0');
  assert.deepEqual(validateWorld(w).errors, []);
});

test('a region named for what grows there gets it, whatever the climate gave', () => {
  const desert = regions => ({
    meta: { aspect: '16:9', seed: 3 },
    regions,
    terrain: {
      masses: [
        {
          id: 'main',
          spine: [
            [32, 28],
            [84, 28],
          ],
          width: 30,
          rough: 0.3,
        },
      ],
      climate: { latTop: 26, latBottom: 18 },
    },
  });
  const biomeAt = (w, p) => w.biomes.findLast(b => pointInPoly(p, b.polygon))?.type;
  const { world: bare } = generateTerrain(desert([]));
  assert.equal(biomeAt(bare, [60, 28]), 'desert');
  assert.equal(biomeAt(bare, [45, 28]), 'desert');
  const { world: named } = generateTerrain(
    desert([
      { name: 'Grey Woods', x: 60, y: 28 },
      { name: 'The Marsh', x: 45, y: 28 },
      { name: 'The Plateau', x: 72, y: 28 },
    ]),
  );
  assert.equal(biomeAt(named, [60, 28]), 'tropical_forest', 'warm woods are tropical');
  assert.equal(biomeAt(named, [45, 28]), 'wetland');
  assert.equal(biomeAt(named, [72, 28]), 'desert', 'a name that says nothing changes nothing');
});
