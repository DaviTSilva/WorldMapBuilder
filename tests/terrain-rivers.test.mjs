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
