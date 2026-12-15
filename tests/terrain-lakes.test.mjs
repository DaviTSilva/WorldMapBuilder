import './helpers.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { validateTerrain } from '../src/terrain/plan.mjs';
import { validateWorld, makeLandTest } from '../src/analysis/validate.mjs';
import { sketchSvg } from '../src/render/sketch.mjs';

const plan = (lake = [40, 28], river = {}) => ({
  meta: { aspect: '16:9', seed: 3 },
  terrain: {
    masses: [
      {
        id: 'main',
        spine: [
          [14, 28],
          [86, 28],
        ],
        width: 36,
        rough: 0.4,
      },
    ],
    ranges: [],
    rivers: [{ name: 'Fading River', source: [70, 20], into: 'Salt Mere', ...river }],
    features: [{ type: 'lake', at: lake, size: 1.4, name: 'Salt Mere', salt: true }],
    climate: { latTop: 40, latBottom: 10 },
  },
});

test('a river may flow into a named lake; an unknown name is still an error', () => {
  assert.deepEqual(validateTerrain(plan()).errors, []);
  const bad = plan();
  bad.terrain.rivers[0].into = 'Nowhere';
  assert.match(validateTerrain(bad).errors.join(' '), /"Nowhere", which is neither/);
});

test('a river planned into a lake ends in it, inland, and never reaches the sea', () => {
  for (const river of [{}, { into: undefined, mouth: [40.5, 28.2] }]) {
    const { world: w } = generateTerrain(plan([40, 28], river));
    const fading = w.rivers.find(r => r.name === 'Fading River');
    assert.ok(fading, 'the river is drawn');
    assert.deepEqual(fading.path.at(-1), [40, 28], 'it ends at the lake');
    const land = makeLandTest(w);
    assert.ok(
      fading.path.every(p => land.inLand(p)),
      'every point of an endorheic river is on land',
    );
    const lake = w.lakes.find(l => l.name === 'Salt Mere');
    assert.ok(lake.salt && land.coastDist([lake.x, lake.y]) > 5);
    assert.deepEqual(
      validateWorld(w).errors.filter(e => /lake|Fading/.test(e)),
      [],
      'a salt lake well inland passes',
    );
  }
});

test('a salt lake on the coast is an error; one close to it is a warning', () => {
  const world = {
    meta: { aspect: '16:9' },
    land: [
      {
        id: 'main',
        polygon: [
          [20, 10],
          [80, 10],
          [80, 46],
          [20, 46],
        ],
      },
    ],
    lakes: [{ name: 'Brine', x: 21, y: 28, rx: 1.2, ry: 0.8, salt: true }],
  };
  assert.match(
    validateWorld(world).errors.join(' '),
    /"Brine" is a salt \(endorheic\) lake but touches the coast/,
  );
  world.lakes[0].x = 22;
  const report = validateWorld(world);
  assert.ok(!report.errors.some(e => e.includes('Brine')));
  assert.match(report.warnings.join(' '), /salt lake "Brine" lies 2\.0 units from the coast/);
  world.lakes[0].x = 30;
  assert.ok(!validateWorld(world).warnings.some(w => w.includes('Brine')));
  world.lakes[0].salt = false;
  world.lakes[0].x = 21;
  assert.ok(
    !validateWorld(world).errors.some(e => e.includes('Brine')),
    'a fresh lake may sit on a coast',
  );
});

test('the sketch paints a salt lake as water inside a salt crust, not as a pale disc', () => {
  const world = {
    meta: { aspect: '16:9' },
    land: [
      {
        polygon: [
          [20, 10],
          [80, 10],
          [80, 46],
          [20, 46],
        ],
      },
    ],
    lakes: [{ name: 'Brine', x: 50, y: 28, rx: 1.2, ry: 0.8, salt: true }],
  };
  // texture-only by default: the vector layer draws the lake; with symbols the painting carries it
  assert.doesNotMatch(sketchSvg(world), /fill="#ece7dc"/);
  const svg = sketchSvg(world, { symbols: true });
  assert.match(svg, /rx="1.65" ry="1.15" fill="#ece7dc"/);
  assert.match(svg, /rx="1.2" ry="0.8" fill="#4f97a8"/);
});
