import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { fbm, curveSpine } from '../src/terrain/height.mjs';
import { distToPolyline } from '../src/core/geometry.mjs';
import { shapeReport } from '../src/analysis/shape.mjs';
import { validateWorld } from '../src/analysis/validate.mjs';
import { PLAN } from './helpers.mjs';

const world = seed => ({ meta: { aspect: '16:9', seed }, terrain: structuredClone(PLAN) });
const metric = (w, id) => parseFloat(shapeReport(w).metrics.find(m => m.id === id).value);

test('the plan becomes named land and ranges, the same way every time', () => {
  const a = generateTerrain(world(3)).world;
  const b = generateTerrain(world(3)).world;
  assert.deepEqual(a.land, b.land);
  assert.deepEqual(
    a.land.slice(0, 2).map(l => l.id),
    ['north', 'isle'],
  );
  assert.equal(a.mountains[0].name, 'Spine');
  assert.equal(validateWorld(a).errors.filter(e => e.startsWith('land')).length, 0);
});

test('coasts drawn from the heightmap are as irregular as the approved base image', () => {
  // the approved base of the review measures ~19% H/V and a 5.6-unit straight run; a coast with
  // directions spread at random measures 17.8% H/V (±8° around two axes is 32° of 180°)
  for (const seed of [1, 2, 3, 4]) {
    const w = generateTerrain(world(seed)).world;
    assert.ok(
      metric(w, 'coastAxisShare') < 25,
      `seed ${seed}: H/V ${metric(w, 'coastAxisShare')}%`,
    );
    assert.ok(
      metric(w, 'coastStraightRun') < 7,
      `seed ${seed}: run ${metric(w, 'coastStraightRun')}`,
    );
  }
});

test('fractal noise has no preferred axis', () => {
  const n = fbm(5, { octaves: 4, scale: 4 });
  let along = 0,
    across = 0;
  for (let i = 0; i < 4000; i++) {
    const x = (i % 80) * 0.37,
      y = Math.floor(i / 80) * 0.41;
    along += Math.abs(n(x + 0.2, y) - n(x, y));
    across += Math.abs(n(x + 0.1414, y + 0.1414) - n(x, y));
  }
  assert.ok(Math.abs(along / across - 1) < 0.15, `${along / across}`);
});

test('ranges bow and wander between the ends the plan gives, unless they are straight', () => {
  const spine = [
    [20, 10],
    [20, 40],
  ];
  const curved = curveSpine(spine, 7);
  assert.deepEqual(curved[0], spine[0]);
  assert.deepEqual(curved.at(-1), spine[1]);
  const off = Math.max(...curved.map(p => distToPolyline(p, spine)));
  assert.ok(off > 1 && off < 5, `largest bend ${off.toFixed(2)} u`);
  // a bend that would leave the land is pulled back onto it
  const narrow = curveSpine(spine, 7, ([x]) => Math.abs(x - 20) < 0.5);
  assert.ok(narrow.every(([x]) => Math.abs(x - 20) < 0.5));
  // straight: true keeps the planned line (a fault scarp, a rift wall)
  const plan = structuredClone(PLAN);
  plan.ranges[0].straight = true;
  const w = generateTerrain({ meta: { aspect: '16:9', seed: 3 }, terrain: plan }).world;
  const bent = generateTerrain(world(3)).world;
  const dev = m =>
    Math.max(...m.mountains[0].path.map(p => distToPolyline(p, PLAN.ranges[0].spine)));
  assert.ok(dev(w) < 1, `straight range strays ${dev(w).toFixed(2)} u`);
  assert.ok(dev(bent) > dev(w), 'the default range bends more');
});
