import './helpers.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { climateField, inlandSeas, biomeArea } from '../src/terrain/climate.mjs';
import { validateTerrain } from '../src/terrain/plan.mjs';
import { pointInPoly } from '../src/core/geometry.mjs';
import { frameOf } from '../src/core/schema.mjs';

const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
/** A sea at x 20-80, y 18-38 closed by four blocks of land, with a 4-unit strait to the east. */
const BLOCKS = {
  north: rect(5, 5, 95, 18),
  south: rect(5, 38, 95, 52),
  west: rect(5, 18, 20, 38),
  eastA: rect(80, 18, 95, 26),
  eastB: rect(80, 30, 95, 38),
};
const world = (latTop, latBottom, without = []) => ({
  meta: { aspect: '16:9', seed: 4 },
  land: Object.entries(BLOCKS)
    .filter(([id]) => !without.includes(id))
    .map(([id, polygon]) => ({ id, polygon })),
  terrain: { coast: 'keep', climate: { latTop, latBottom }, drainage: false },
});
const climateOf = w => {
  const { world: out, field } = generateTerrain(w);
  const F = frameOf(out);
  const c = climateField(field, out.terrain, F, 4);
  const at = ([x, y]) => Math.floor(y / field.cell) * field.w + Math.floor(x / field.cell);
  const biome = p => out.biomes.findLast(b => pointInPoly(p, b.polygon))?.type;
  return { ...c, at, biome, F, field };
};

test('a sea closed by land is inland; a gulf open to one side is not', () => {
  const closed = climateOf(world(34, 6));
  assert.equal(closed.inland.at([50, 28]), 2, 'warm inland sea');
  const gulf = climateOf(world(34, 6, ['north']));
  assert.equal(gulf.inland.at([50, 28]), 0);
  const cold = climateOf(world(75, 50));
  assert.equal(cold.inland.at([50, 28]), 1, 'inland but too cold to feed rain');
});

test('rule 1: trade winds off a warm inland sea wet the shore downwind', () => {
  // the sea at ~20°: the north-east trades blow across it onto its south shore
  const shore = [50, 39.5];
  const closed = climateOf(world(34, 6));
  const gulf = climateOf(world(34, 6, ['north']));
  const wet = closed.rain[closed.at(shore)],
    dry = gulf.rain[gulf.at(shore)];
  assert.ok(wet > dry + 0.2, `rain on the south shore: ${wet.toFixed(2)} vs ${dry.toFixed(2)}`);
  // it fades inland
  const deep = [50, 50];
  assert.ok(closed.rain[closed.at(deep)] < wet - 0.1);
});

test('rule 2: the shores of an inland sea at 30-42° are mediterranean', () => {
  // the north shore at ~37°
  const shore = [50, 16.8];
  const closed = climateOf(world(46, 18));
  assert.equal(closed.biome(shore), 'mediterranean');
  const open = climateOf(world(46, 18, ['south']));
  assert.notEqual(open.biome(shore), 'mediterranean', 'a north shore of an open sea is not');
  assert.notEqual(closed.biome([50, 8]), 'mediterranean', 'the interior behind the shore is not');
});

test('a forced biome may be a disc, a polygon or a band along a coast', () => {
  const band = biomeArea(
    {
      coast: [
        [10, 10],
        [30, 10],
      ],
      width: 2,
    },
    1,
  );
  assert.ok(band([20, 10.5]) && !band([20, 15]));
  const poly = biomeArea({ polygon: rect(10, 10, 20, 20) }, 1);
  assert.ok(poly([15, 15]) && !poly([25, 15]));
  const disc = biomeArea({ at: [50, 30], size: 3 }, 1);
  assert.ok(disc([50, 30]) && !disc([58, 30]));
  const plan = f => ({
    terrain: { coast: 'keep', features: [{ type: 'biome', biome: 'mediterranean', ...f }] },
    land: [{ id: 'a', polygon: rect(0, 0, 50, 50) }],
  });
  assert.deepEqual(
    validateTerrain(
      plan({
        coast: [
          [1, 1],
          [9, 1],
        ],
        width: 2,
      }),
    ).errors,
    [],
  );
  assert.deepEqual(validateTerrain(plan({ polygon: rect(1, 1, 9, 9) })).errors, []);
  assert.match(
    validateTerrain(plan({})).errors.join(' '),
    /give "at" \(and size\), a "polygon" or a "coast"/,
  );
});

test('inlandSeas needs no plan: it reads the land of the field', () => {
  const { field, F, lat } = climateOf(world(34, 6));
  const seas = inlandSeas(field, F, lat);
  assert.equal(seas.at([50, 28]), 2);
  assert.equal(seas.distance([50, 17]), 1);
  assert.equal(seas.distance([50, 8]), Infinity);
});
