import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { landIntegrity, sidesTouched } from '../src/terrain/integrity.mjs';
import { validateWorld } from '../src/analysis/validate.mjs';
import { composeMap } from '../src/render/compose.mjs';

const world = masses => ({ meta: { aspect: '16:9', seed: 5 }, terrain: { masses } });
const reach = {
  id: 'reach',
  name: 'The Reach',
  spine: [
    [25, 20],
    [50, 22],
    [75, 20],
  ],
  width: 22,
};

test('an island of the story that fuses with the mainland is an error', () => {
  const near = {
    id: 'tessaly',
    name: 'Tessaly',
    spine: [
      [45, 33],
      [55, 33],
    ],
    width: 6,
  };
  const fused = generateTerrain(world([reach, near])).world;
  assert.ok(!fused.land.some(l => l.name === 'Tessaly'));
  assert.match(landIntegrity(fused).join('\n'), /"Tessaly".*joined to "The Reach"/);
  const apart = {
    ...near,
    spine: [
      [45, 45],
      [55, 45],
    ],
  };
  const ok = generateTerrain(world([reach, apart])).world;
  assert.ok(ok.land.some(l => l.name === 'Tessaly'));
  assert.deepEqual(landIntegrity(ok), []);
  // a small one-point island on the mainland's coast is swallowed too
  const rock = { id: 'rock', name: "Corrin's Rock", spine: [[50, 32]], width: 3 };
  assert.match(
    landIntegrity(generateTerrain(world([reach, rock])).world).join('\n'),
    /"Corrin's Rock".*joined to "The Reach"/,
  );
  // lobes of one land are meant to fuse: an unnamed mass, or one with the same name
  const lobe = { ...near, name: 'The Reach' };
  assert.deepEqual(landIntegrity(generateTerrain(world([reach, lobe])).world), []);
});

test('land that runs off the frame is an error, unless the plan says it goes on past the map', () => {
  const wide = {
    ...reach,
    spine: [
      [4, 20],
      [50, 22],
      [75, 20],
    ],
  };
  const cut = generateTerrain(world([wide])).world;
  assert.deepEqual(sidesTouched(cut.land[0].polygon, 100, 56.25), ['w']);
  assert.match(landIntegrity(cut).join('\n'), /"The Reach" runs off the west edge.*beyondFrame/);
  assert.ok(validateWorld(cut).errors.some(e => /runs off the west edge/.test(e)));
  const meant = generateTerrain(world([{ ...wide, beyondFrame: true }])).world;
  assert.deepEqual(landIntegrity(meant), []);
  assert.deepEqual(landIntegrity(generateTerrain(world([reach])).world), []);
});

test('a current drawn over land is an error, and the map never draws it there', () => {
  const w = generateTerrain(world([reach])).world;
  w.seaFeatures = [
    {
      type: 'current',
      name: 'Cold Drift',
      path: [
        [30, 21],
        [50, 22],
        [70, 21],
      ],
      temperature: 'cold',
    },
  ];
  assert.ok(validateWorld(w).errors.some(e => /current "Cold Drift".*on land/.test(e)));
  const { svg } = composeMap(w, { artHref: null, symbols: false });
  assert.match(svg, /<mask id="seaholes"/);
  assert.match(svg, /<g id="sea-features" mask="url\(#seaholes\)">/);
});
