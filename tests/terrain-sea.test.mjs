import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { shapeReport } from '../src/analysis/shape.mjs';
import { validateWorld, makeLandTest } from '../src/analysis/validate.mjs';
import { composeSvg } from '../src/render/compose.mjs';
import { sketchSvg } from '../src/render/sketch.mjs';

// an island ringed by reefs, a sandbank, a current and a trench
const world = {
  meta: { aspect: '16:9', seed: 4, language: 'pt' },
  terrain: {
    masses: [
      {
        id: 'isle',
        name: 'Ilha',
        spine: [
          [40, 22],
          [56, 30],
        ],
        width: 16,
        rough: 0.4,
      },
    ],
    features: [
      { type: 'reef_belt', around: 'isle', distance: 2, width: 0.9, name: 'Recifes' },
      { type: 'shoal', at: [75, 40], size: 2, name: 'Baixio' },
      {
        type: 'current',
        path: [
          [10, 50],
          [30, 48],
          [60, 50],
          [90, 46],
        ],
        width: 1.6,
        name: 'Corrente',
      },
      {
        type: 'trench',
        path: [
          [85, 5],
          [92, 30],
        ],
        name: 'Fossa',
      },
    ],
  },
};

test('sea features: generated from the plan, reefs and shoals only in the sea', () => {
  const { world: w } = generateTerrain(world);
  assert.deepEqual(
    w.seaFeatures.map(s => s.type),
    ['reef', 'shoal', 'current', 'trench'],
  );
  const T = makeLandTest(w);
  const reef = w.seaFeatures[0];
  const pts = reef.polygons.flat();
  assert.ok(reef.polygons.length >= 2, 'the reef is broken by passages');
  assert.ok(pts.filter(p => T.inLand(p)).length / pts.length < 0.05);
  // the belt stays near the distance asked for
  const near = pts.filter(p => T.coastDist(p) > 0.6 && T.coastDist(p) < 3.8).length / pts.length;
  assert.ok(near > 0.8, `${(near * 100) | 0}% of the reef at 0.6-3.8 units from the coast`);
  assert.deepEqual(validateWorld(w).errors, []);
  const sea = shapeReport(w).metrics.find(m => m.id === 'seaHazards');
  assert.equal(sea.ok, true);
  assert.equal(sea.value, '4/4');
});

test('sea features: drawn on the map with legend rows, painted as shallow and deep water', () => {
  const { world: w } = generateTerrain(world);
  const svg = composeSvg(w, { artHref: null });
  assert.match(svg, /<g id="sea-features"[^>]*>.*url\(#reefMarks\)/s);
  for (const row of ['Recife', 'Baixio', 'Corrente marítima', 'Fossa oceânica'])
    assert.ok(svg.includes(`>${row}</text>`), row);
  assert.ok(svg.includes('Corrente') && svg.includes('Fossa'));
  const sketch = sketchSvg(w);
  assert.ok(sketch.includes('#7fb8b4') && sketch.includes('#173a57'));
});

test('sea features: unknown types are errors; a plan feature left undrawn fails the metric', () => {
  const { world: w } = generateTerrain(world);
  const bad = {
    ...w,
    seaFeatures: [
      ...w.seaFeatures,
      {
        type: 'whirlpool',
        path: [
          [1, 1],
          [2, 2],
        ],
      },
    ],
  };
  assert.ok(validateWorld(bad).errors.some(e => e.includes('whirlpool')));
  const missing = { ...w, seaFeatures: w.seaFeatures.slice(1) };
  const sea = shapeReport(missing).metrics.find(m => m.id === 'seaHazards');
  assert.equal(sea.ok, false);
});
