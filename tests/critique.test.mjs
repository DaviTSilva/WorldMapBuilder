import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { exampleWorld } from './helpers.mjs';
import { Project } from '../src/core/project.mjs';
import { startMock } from './mock-llm.mjs';
import {
  critique,
  applyCritique,
  worldSummary,
  normalizeCritique,
  viewCopy,
} from '../src/analysis/critique.mjs';
import { complete, ManualStep } from '../src/analysis/llm.mjs';
import { svgToPng } from '../src/render/raster.mjs';

const png = (file, w, h) =>
  svgToPng(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#3a6"/></svg>`,
    file,
  );

test('the summary names the land, ranges and rivers the critic should look for', () => {
  const text = worldSummary(exampleWorld());
  assert.match(text, /^land /m);
  assert.match(text, /^river /m);
  assert.match(text, /box \[\d+, \d+, \d+, \d+\]/);
});

test('a critique answer is sorted by severity and cleaned', () => {
  const c = normalizeCritique({
    verdict: 'maybe',
    findings: [
      { problem: 'a', severity: 'low' },
      { problem: 'b', severity: 'high', fix: 'paint' },
      {},
    ],
  });
  assert.equal(c.verdict, 'revise');
  assert.deepEqual(
    c.findings.map(f => f.problem),
    ['b', 'a'],
  );
  assert.equal(c.findings[1].fix, 'world');
});

test('big images are downscaled for the model, small ones are sent as they are', () => {
  const project = Project.create('t-view');
  const big = png(project.file('big.png'), 3000, 1688);
  const small = png(project.file('small.png'), 800, 450);
  const view = viewCopy(big, project.file('view.png'));
  assert.equal(readFileSync(view).readUInt32BE(16), 1568);
  assert.equal(viewCopy(small, project.file('view2.png')), small);
});

test('critique sends the painting to a vision model and --apply keeps a world that is no worse', async () => {
  const mock = await startMock();
  try {
    const project = Project.create('t-critique');
    project.saveWorld(exampleWorld());
    project.cfg.llm = { provider: 'openai', baseUrl: mock.url, model: 'mock' };
    process.env.OPENAI_API_KEY = 'test';
    const image = png(project.file('painting.png'), 640, 360);
    const result = await critique(project, { image, say: () => {} });
    assert.equal(mock.calls.at(-1), 'critique');
    assert.equal(mock.images.at(-1), 1, 'the painting went as an image part');
    assert.equal(result.findings[0].severity, 'high');
    assert.ok(existsSync(project.file('critique', 'critique.md')));

    const applied = await applyCritique(project, result, { say: () => {} });
    assert.equal(mock.calls.at(-1), 'critique-repair');
    assert.equal(mock.images.at(-1), 0);
    assert.equal(applied.applied, true);
    assert.ok(existsSync(project.file('world.before-critique.json')));
  } finally {
    mock.close();
  }
});

test('the manual provider stops with the images to attach', async () => {
  const project = Project.create('t-critique-manual');
  const image = png(project.file('p.png'), 64, 36);
  await assert.rejects(
    complete({
      system: 's',
      user: 'u',
      images: [image],
      cfg: { provider: 'manual' },
      manualFile: 'x',
    }),
    e => e instanceof ManualStep && e.images[0] === image,
  );
});
