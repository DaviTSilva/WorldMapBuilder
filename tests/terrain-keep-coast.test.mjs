import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { validateTerrain } from '../src/terrain/plan.mjs';
import { distToPolyline, pointInPoly } from '../src/core/geometry.mjs';

// a hand-drawn continent (an irregular outline, as an approved or imported coast would be) with a
// river across it and an inlet on the east coast where it ends
const outline = [
  [8, 14],
  [20, 9],
  [34, 12],
  [47, 8],
  [62, 11],
  [78, 9],
  [90, 15],
  [91, 25],
  [84, 27.5],
  [91, 30],
  [88, 42],
  [72, 47],
  [55, 44],
  [40, 48],
  [24, 45],
  [12, 40],
  [6, 28],
];
const world = (terrain = {}) => ({
  meta: { aspect: '16:9', seed: 4 },
  land: [{ id: 'main', polygon: outline }],
  terrain: {
    coast: 'keep',
    ranges: [
      {
        name: 'West Range',
        spine: [
          [16, 16],
          [14, 28],
          [18, 38],
        ],
        height: 0.8,
        width: 2.5,
      },
    ],
    rivers: [
      {
        name: 'Wide',
        source: [20, 28],
        via: [
          [45, 34],
          [66, 24],
        ],
        mouth: [84, 27.5],
        major: true,
      },
    ],
    climate: { latTop: 14, latBottom: -4 },
    ...terrain,
  },
});

test('keep coast: the land stays exactly as it was; rivers, streams and biomes are drawn on it', () => {
  const { world: w, warnings } = generateTerrain(world());
  assert.equal(w.land.length, 1);
  assert.deepEqual(w.land[0].polygon, outline);
  const wide = w.rivers.find(r => r.name === 'Wide');
  assert.ok(wide, 'the planned river is drawn');
  // the places the story puts on the river stay on its bank, meanders and all
  for (const v of [
    [45, 34],
    [66, 24],
  ])
    assert.ok(distToPolyline(v, wide.path) < 0.8, `passes [${v}]`);
  assert.ok(
    w.rivers.some(r => r.stream),
    'unnamed streams feed it',
  );
  assert.ok(
    w.biomes.some(b => b.type === 'tropical_forest'),
    'an equatorial forest',
  );
  // everything drawn is on the kept land
  const onLand = p => pointInPoly(p, outline);
  for (const b of w.biomes) {
    const off = b.polygon.filter(
      p => !onLand(p) && distToPolyline(p, [...outline, outline[0]]) > 0.6,
    );
    assert.deepEqual(off, [], `${b.type} stays on the land`);
  }
  assert.deepEqual(
    warnings.filter(m => /no way|ignored/.test(m)),
    [],
  );
});

test('keep coast: landforms are ignored with a warning; a delta never crosses to another coast', () => {
  const { world: w, warnings } = generateTerrain(
    world({
      features: [
        { type: 'bay', at: [50, 46], size: 3 },
        { type: 'delta', river: 'Wide', channels: 5, width: 3 },
      ],
    }),
  );
  assert.deepEqual(w.land[0].polygon, outline, 'the bay did not bite the coast');
  assert.ok(warnings.some(m => /^bay .*ignored, the coast is kept/.test(m)));
  const mouth = w.rivers.find(r => r.name === 'Wide').path.at(-1);
  for (const c of w.rivers.filter(r => r.delta === 'Wide'))
    assert.ok(
      Math.hypot(c.path.at(-1)[0] - mouth[0], c.path.at(-1)[1] - mouth[1]) <= 3 * 1.6,
      'every distributary ends near the river mouth',
    );
});

test('keep coast: plan validation', () => {
  assert.deepEqual(validateTerrain(world()).errors, [], 'no masses needed when the coast is kept');
  assert.ok(
    validateTerrain(world({ coast: 'redraw' })).errors.some(e =>
      /"keep" is the only value/.test(e),
    ),
  );
  const bare = world();
  delete bare.land;
  assert.ok(validateTerrain(bare).errors.some(e => /no land\[\] to keep/.test(e)));
});
