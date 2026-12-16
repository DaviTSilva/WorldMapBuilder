import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { shapeReport } from '../src/analysis/shape.mjs';
import { validateWorld } from '../src/analysis/validate.mjs';
import { pointInPoly } from '../src/core/geometry.mjs';

const world = {
  meta: { aspect: '16:9', seed: 5 },
  terrain: {
    masses: [
      {
        id: 'main',
        spine: [
          [12, 28],
          [84, 28],
        ],
        width: 36,
        rough: 0.4,
      },
    ],
    ranges: [
      {
        name: 'Wall',
        spine: [
          [45, 14],
          [45, 30],
        ],
        height: 0.9,
        width: 3,
      },
    ],
    rivers: [
      { name: 'Great', source: [18, 20], mouth: [97, 28], major: true },
      { name: 'Side', source: [55, 44], into: 'Great' },
      { name: 'Lost', source: [2, 2] },
    ],
    features: [{ type: 'delta', river: 'Great', channels: 5, width: 3.5 }],
  },
};
const metric = (w, id) => shapeReport(w).metrics.find(m => m.id === id);

test('rivers run from their source to the sea, meander and join their parent', () => {
  const { world: w, warnings } = generateTerrain(world);
  const great = w.rivers.find(r => r.name === 'Great');
  const side = w.rivers.find(r => r.name === 'Side');
  assert.ok(great.path.at(-1)[0] > 85, 'the Great river reaches the east coast it was sent to');
  assert.ok(
    great.path.some(p => p[0] > 44 && p[0] < 46 && p[1] > 30),
    'it goes round the south end of the range instead of over it',
  );
  assert.ok(metric(w, 'riverSinuosity').ok, metric(w, 'riverSinuosity').value);
  const end = side.path.at(-1);
  assert.ok(
    great.path.some(p => Math.hypot(p[0] - end[0], p[1] - end[1]) < 0.6),
    'the tributary ends on the Great river',
  );
  assert.match(warnings.join(' '), /"Lost": its source .* is in the sea/);
  const errors = validateWorld(w).errors.filter(e => e.includes('river'));
  assert.deepEqual(errors, []);
});

test('a delta feature splits the mouth into channels around river islands (delta metric)', () => {
  const { world: w } = generateTerrain(world);
  const arms = w.rivers.filter(r => r.delta === 'Great');
  assert.ok(arms.length >= 3, `${arms.length} distributaries`);
  for (const a of arms)
    assert.ok(
      !w.land.some(l => pointInPoly(a.path.at(-1), l.polygon)),
      'every arm reaches the sea',
    );
  const m = metric(w, 'delta');
  assert.equal(m.ok, true, m.value);
});

test('on a map cut out of a continent, rivers and streams run off the frame instead of vanishing', () => {
  const inland = {
    meta: { aspect: '16:9', seed: 3 },
    terrain: {
      // land well past every edge: no sea anywhere on the map
      masses: [
        {
          id: 'all',
          spine: [
            [-10, 28],
            [110, 28],
          ],
          width: 120,
          rough: 0.2,
        },
      ],
      ranges: [],
      rivers: [
        // a mouth past the bottom edge, as a model writes it for a river that leaves the map
        { name: 'South', source: [30, 10], via: [[32, 30]], mouth: [34, 60], major: true },
        // no mouth at all: it leaves at the cheapest edge
        { name: 'Wander', source: [70, 30] },
      ],
      features: [],
    },
  };
  const { world: w, warnings } = generateTerrain(inland);
  assert.doesNotMatch(warnings.join(' '), /no way to the sea/);
  const H = 100 * (9 / 16);
  const south = w.rivers.find(r => r.name === 'South').path.at(-1);
  assert.ok(south[1] >= H - 0.01, `South reaches the bottom edge (${south})`);
  assert.ok(Math.abs(south[0] - 34) < 4.5, 'near the mouth it was given');
  const wander = w.rivers.find(r => r.name === 'Wander').path.at(-1);
  const W = 100;
  assert.ok(
    wander[0] <= 0.01 || wander[1] <= 0.01 || wander[0] >= W - 0.01 || wander[1] >= H - 0.01,
    `Wander ends on the frame (${wander})`,
  );
  assert.ok(
    w.rivers.some(r => !r.name),
    'unnamed streams still form, draining off the map',
  );
});
