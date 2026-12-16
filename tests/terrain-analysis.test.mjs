import './helpers.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { EXAMPLE_DIR, exampleWorld } from './helpers.mjs';
import { schemaCoverage, normName } from '../src/analysis/coverage.mjs';
import { shapeReport } from '../src/analysis/shape.mjs';
import { validateWorld } from '../src/analysis/validate.mjs';
import { analyze } from '../src/analysis/analyze.mjs';
import { terrainText } from '../src/terrain/plan.mjs';
import { Project } from '../src/core/project.mjs';
import { startMock } from './mock-llm.mjs';

const PLAN = {
  masses: [
    {
      id: 'hallund',
      name: 'Hallund',
      spine: [
        [14, 12],
        [36, 26],
        [60, 44],
      ],
      width: [12, 30, 14],
    },
    { id: 'vesper-maior', name: 'Vesper Maior', spine: [[85, 17]], width: 8 },
  ],
  rivers: [{ name: 'Rio Sor', source: [30, 27] }],
  features: [
    { type: 'reef_belt', around: 'vesper-maior', distance: 1.5, name: 'Dentes de Vesper' },
    { type: 'delta', river: 'Rio Sor', channels: 4 },
  ],
  climate: { latTop: 55, latBottom: 35 },
};

test('coverage: every place of the digest is looked up by name on the map and in the plan', () => {
  assert.equal(normName('  Río  Grandé!'), 'rio grande');
  const world = { ...exampleWorld(), terrain: PLAN };
  const digest = {
    nations: [{ name: 'Aldrenor' }],
    places: [
      { name: 'Hallund', kind: 'island' },
      { name: 'Dentes de Vesper', kind: 'reef' }, // a plan feature
      { name: 'Delta do Rio Sor', kind: 'delta' }, // named after its river
      { name: 'Rio Sor (o velho)', kind: 'river' }, // a longer form of a map name
      { name: 'Fossa Escura', kind: 'trench' },
      { name: 'Mar', kind: 'sea' }, // too short to match "Marcoverde"-like names by accident
    ],
  };
  const c = schemaCoverage(digest, world);
  assert.equal(c.places, 7);
  assert.deepEqual(
    c.missing.map(m => m.name),
    ['Fossa Escura', 'Mar'],
  );
  const metric = shapeReport({ ...world, meta: { ...world.meta, coverage: c } }).metrics.find(
    m => m.id === 'schemaCoverage',
  );
  assert.equal(metric.ok, false);
  assert.equal(metric.value, '2');
  assert.match(metric.detail, /Fossa Escura \(trench\)/);
  assert.equal(shapeReport(world).metrics.find(m => m.id === 'schemaCoverage').ok, null);
});

test('coverage: a place left off the map on purpose (meta.offMap) is not missing', () => {
  const world = { ...exampleWorld(), terrain: PLAN };
  world.meta = {
    ...world.meta,
    offMap: [{ name: 'Northern Sea', reason: 'beyond the top edge' }, 'Old Capital'],
  };
  const digest = {
    places: [
      { name: 'Northern Sea', kind: 'sea' },
      { name: 'old capital', kind: 'city' },
      { name: 'Lost Trench', kind: 'trench' },
    ],
  };
  const c = schemaCoverage(digest, world);
  assert.deepEqual(
    c.missing.map(m => m.name),
    ['Lost Trench'],
  );
  assert.deepEqual(c.offMap, [
    { name: 'Northern Sea', kind: 'sea', reason: 'beyond the top edge' },
    { name: 'old capital', kind: 'city' },
  ]);
  const metricOf = w => shapeReport(w).metrics.find(m => m.id === 'schemaCoverage');
  // coverage measured before the decision was written down: the metric applies meta.offMap itself
  const stale = { places: 3, onMap: 0, missing: digest.places };
  const metric = metricOf({ ...world, meta: { ...world.meta, coverage: stale } });
  assert.equal(metric.value, '1');
  assert.match(metric.detail, /off the map by decision: Northern Sea, old capital/);
  const green = metricOf({
    ...world,
    meta: { ...world.meta, offMap: ['Lost Trench'], coverage: c },
  });
  assert.equal(green.ok, true);
  // a decision that is out of date (the place is on the map) is reported
  const drawn = { ...world, meta: { ...world.meta, offMap: ['Aldrenor'] } };
  assert.ok(
    validateWorld(drawn).warnings.some(w => w.includes('"Aldrenor" is listed in meta.offMap')),
  );
});

test('analysis: the model writes a terrain plan and the code draws the land from it', async () => {
  const mock = await startMock({ terrain: PLAN });
  const log = [];
  try {
    const project = Project.create('t-terrain-analyze');
    project.update({ aspect: '16:9' });
    await project.importStory(resolve(EXAMPLE_DIR, 'story.md'));
    project.cfg.llm = { provider: 'openai', baseUrl: mock.url, model: 'mock' };
    process.env.OPENAI_API_KEY = 'test';
    const { world, report } = await analyze(project, { say: s => log.push(s) });
    const worldPrompt = mock.prompts[mock.calls.indexOf('world')];
    assert.ok(worldPrompt.includes('TERRAIN PLAN') && worldPrompt.includes('reef_belt'));
    assert.ok(
      log.some(l => /terrain: \d+ land polygon/.test(l)),
      'the plan was drawn',
    );
    // a repair round never gets the generated geometry back
    const repair = mock.prompts[mock.calls.indexOf('repair')];
    if (repair) assert.ok(!/"biomes":\[\{/.test(repair) && repair.includes('"terrain"'));
    assert.deepEqual(report.errors, []);
    assert.ok(world.meta.coverage && Number.isFinite(world.meta.coverage.places));

    // --no-terrain: the old prompt, the model draws the land
    await analyze(project, { redo: 'world', terrain: false, say: () => {} });
    const lastWorld = mock.prompts[mock.calls.lastIndexOf('world')];
    assert.ok(!lastWorld.includes('TERRAIN PLAN'));
    // a coast the model draws itself must have a real shape: rectangles go back to it as errors
    const after = mock.calls.slice(mock.calls.lastIndexOf('world'));
    assert.ok(after.includes('repair'), 'the outline problems are sent back');
    const repairPrompt = mock.prompts[mock.calls.lastIndexOf('repair')];
    assert.match(repairPrompt, /axis-aligned rectangles/);
  } finally {
    mock.close();
  }
});

test('the terrain plan format shown to the model lists every feature type', () => {
  const text = terrainText();
  for (const type of ['isthmus', 'delta', 'reef_belt', 'current', 'trench', 'biome'])
    assert.ok(text.includes(type), type);
});
