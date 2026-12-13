import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { isthmusWidth } from '../src/terrain/features.mjs';
import { shapeReport } from '../src/analysis/shape.mjs';
import { pointInPoly, polyArea } from '../src/core/geometry.mjs';

const plan = features => ({
  meta: { aspect: '16:9', seed: 4 },
  terrain: {
    masses: [
      {
        id: 'north',
        spine: [
          [15, 10],
          [45, 10],
        ],
        width: 14,
      },
      {
        id: 'south',
        spine: [
          [55, 45],
          [85, 45],
        ],
        width: 14,
      },
    ],
    features,
  },
});
const metric = (w, id) => shapeReport(w).metrics.find(m => m.id === id);
const onLand = (w, p) => w.land.some(l => pointInPoly(p, l.polygon));

test('an isthmus joins two masses, winding and pinched (isthmus metric)', () => {
  const { world } = generateTerrain(
    plan([{ type: 'isthmus', from: [40, 16], to: [60, 39], minWidth: 1, maxWidth: 4 }]),
  );
  const m = metric(world, 'isthmus');
  assert.equal(m.ok, true, `${m.value} ${m.detail ?? ''}`);
  const merged = world.land.filter(l => polyArea(l.polygon) > 100);
  assert.equal(merged.length, 1, 'north, isthmus and south are one landmass');
  assert.equal(isthmusWidth(0, 1, 4), 4);
  assert.ok(isthmusWidth(0.5, 1, 4) < 1.5);
});

test('without an isthmus feature the metric is not measured; a cut isthmus fails', () => {
  assert.equal(metric(generateTerrain(plan([])).world, 'isthmus').ok, null);
  const cut = generateTerrain(plan([{ type: 'isthmus', from: [40, 16], to: [60, 39] }])).world;
  cut.land = cut.land.filter(l => polyArea(l.polygon) > 100).slice(0, 0); // no land at all
  assert.equal(metric(cut, 'isthmus').ok, false);
});

test('bays bite into the coast, archipelagos make islands, lakes and volcanoes are placed', () => {
  const world = generateTerrain(
    plan([
      { type: 'bay', at: [30, 15], size: 3 },
      {
        type: 'archipelago',
        path: [
          [70, 8],
          [90, 20],
        ],
        count: 8,
        size: 1.4,
        ageGradient: 'east-old',
        volcanic: true,
      },
      { type: 'lake', at: [20, 9], size: 1.2, name: 'Mere' },
    ]),
  ).world;
  assert.equal(onLand(world, [30, 15]), false, 'the bay centre is sea');
  assert.ok(onLand(world, [20, 9]));
  const islands = world.land.filter(
    l => l.id.startsWith('islet') || l.id.startsWith('archipelago'),
  );
  assert.ok(islands.length >= 4, `${islands.length} islands`);
  assert.equal(world.lakes[0].name, 'Mere');
  assert.ok(world.volcanoes.length >= 1);
});
