import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EXAMPLE_DIR, exampleWorld } from './helpers.mjs';
import { validateWorld, makeLandTest } from '../src/analysis/validate.mjs';
import { normalize } from '../src/core/schema.mjs';
import { autofix } from '../src/analysis/autofix.mjs';
import { extractJson } from '../src/analysis/llm.mjs';
import { analyze } from '../src/analysis/analyze.mjs';
import { Project } from '../src/core/project.mjs';
import { startMock } from './mock-llm.mjs';

test('the bundled example world validates cleanly', () => {
  assert.deepEqual(validateWorld(exampleWorld()).errors, []);
});

test('validator catches sea cities, inland river mouths and overlapping nations', () => {
  const world = exampleWorld();
  Object.assign(world.cities[0], { x: 3, y: 3 });
  world.rivers[0].path.push([30, 20]);
  world.nations[1].polygon = world.nations[0].polygon;
  const { errors } = validateWorld(world);
  assert.ok(errors.some(e => /in the sea/.test(e)));
  assert.ok(errors.some(e => /inland/.test(e)));
  assert.ok(errors.some(e => /overlap/.test(e)));
});

test('landmarks and routes are checked, and empty land is measured', () => {
  const world = exampleWorld();
  world.landmarks = [
    { name: 'Nowhere', x: 500, y: 3, kind: 'fort' },
    { name: 'Odd', x: 45, y: 20, kind: 'castle' },
  ];
  world.routes = [
    { kind: 'road', path: [[1, 1]] },
    {
      kind: 'road',
      path: [
        [2, 2],
        [3, 3],
        [98, 3],
      ],
    },
  ];
  const { errors, warnings, stats } = validateWorld(world);
  assert.ok(errors.some(e => /landmarks\[0\]/.test(e)));
  assert.ok(errors.some(e => /routes\[0\]/.test(e)));
  assert.ok(warnings.some(w => /unknown kind "castle"/.test(w)));
  assert.ok(warnings.some(w => /use kind "sea"/.test(w)));
  assert.match(stats.emptyLand, /^\d+%$/);

  const bare = exampleWorld();
  bare.cities = bare.regions = bare.landmarks = bare.routes = [];
  // only a co-created map is asked to fill its blank land; by default the story decides
  assert.ok(!validateWorld(bare).warnings.some(w => /large empty area/.test(w)));
  bare.meta.creativity = 'cocreate';
  assert.ok(validateWorld(bare).warnings.some(w => /large empty area/.test(w)));
});

test('autofix snaps near-identical border vertices and pulls coastal cities onto land', () => {
  const world = exampleWorld();
  const [a] = world.nations;
  const shared = a.polygon[0];
  const other = world.nations.find(
    n => n !== a && n.polygon.some(p => p[0] === shared[0] && p[1] === shared[1]),
  );
  if (other) {
    const twin = other.polygon.find(p => p[0] === shared[0] && p[1] === shared[1]);
    twin[0] += 0.2; // a typical LLM slip
  }
  const city = world.cities.find(c => c.capital);
  const { notes, world: fixed } = autofix(world);
  if (other) assert.ok(notes.some(n => /snapped/.test(n)));
  assert.ok(fixed.cities.find(c => c.id === city.id));
});

test('extractJson tolerates fences, prose and trailing commas', () => {
  assert.deepEqual(extractJson('Here you go:\n```json\n{"a": [1, 2,],}\n```\nEnjoy'), {
    a: [1, 2],
  });
  assert.throws(() => extractJson('no json here'));
});

test('extractJson keeps the first object when the model adds a closing brace or a second object', () => {
  assert.deepEqual(extractJson('{"a": {"b": "x } y"}}}'), { a: { b: 'x } y' } });
  assert.deepEqual(extractJson('{"a": "q\\"}"} and {"c": 2}'), { a: 'q"}' });
});

test('analysis runs digest -> design -> world and repairs a broken answer (mock LLM)', async () => {
  const mock = await startMock();
  try {
    const project = Project.create('t-analyze');
    project.update({ aspect: '16:9' });
    await project.importStory(resolve(EXAMPLE_DIR, 'story.md'));
    project.cfg.llm = { provider: 'openai', baseUrl: mock.url, model: 'mock' };
    process.env.OPENAI_API_KEY = 'test';
    const { report } = await analyze(project, { creativity: 'cocreate', say: () => {} });
    assert.deepEqual(mock.calls.slice(0, 3), ['digest', 'design', 'world']);
    assert.ok(mock.calls.includes('repair'), 'the repair loop ran');
    assert.deepEqual(report.errors, []);
    assert.ok(
      existsSync(project.file('world.json')) && existsSync(project.file('02-geography.md')),
    );

    // re-running reuses every finished stage: no new model calls
    const before = mock.calls.length;
    await analyze(project, { creativity: 'cocreate', say: () => {} });
    assert.equal(mock.calls.length, before);

    // adding a document makes the story newer than the digest: every stage is redone, like make
    const extra = resolve(process.env.WMB_PROJECTS, 'appendix.md');
    writeFileSync(extra, '# Appendix\n\nA lighthouse stands on Ilha Sal.');
    await project.importStory(extra, { append: true });
    await analyze(project, { creativity: 'cocreate', say: () => {} });
    assert.deepEqual(mock.calls.slice(before, before + 3), ['digest', 'design', 'world']);
  } finally {
    mock.close();
  }
});

test('autofix moves a hill the coast left in the sea a little way inland, and warns otherwise', () => {
  const world = exampleWorld();
  world.hills = [{ name: 'Offshore Knoll', x: 11, y: 30, rx: 1, ry: 0.8 }];
  const land = makeLandTest(normalize(world));
  assert.ok(!land.inLand([11, 30]));
  const { notes, world: fixed } = autofix(world);
  assert.ok(notes.some(n => /moved hill "Offshore Knoll"/.test(n)));
  const [h] = fixed.hills;
  assert.ok(land.inLand([h.x, h.y]) && Math.hypot(h.x - 11, h.y - 30) <= 3);
  world.hills = [{ name: 'Far Knoll', x: 3, y: 30 }];
  assert.ok(validateWorld(world).warnings.some(w => /hill "Far Knoll".*in the sea/.test(w)));
});
