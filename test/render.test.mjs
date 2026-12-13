import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EXAMPLE_DIR, exampleWorld } from './helpers.mjs';
import { Project } from '../src/core/project.mjs';
import { readStory } from '../src/core/story.mjs';
import { buildSketch } from '../src/render/sketch.mjs';
import { compose, composeMap } from '../src/render/compose.mjs';

test('sketch, guide and final SVG/PNG are produced from world.json alone', () => {
  const project = Project.create('t-compose');
  project.saveWorld(exampleWorld());
  buildSketch(project.world(), project.file('sketch'));
  assert.ok(
    existsSync(project.file('sketch/sketch.png')) && existsSync(project.file('sketch/guide.png')),
  );
  const out = compose(project, { pngWidth: 1200 });
  const svg = readFileSync(out.svg, 'utf8');
  for (const text of [
    'Aldren',
    'Hochstadt',
    'Califado de Qasr-Ibar',
    'Montes Dente-de-Lobo',
    'LEGENDA',
    'id="borders"',
  ])
    assert.ok(svg.includes(text), text);
  assert.ok(existsSync(out.png));
});

test('at least 90 % of the example labels find a collision-free position', () => {
  const { stats } = composeMap(exampleWorld(), { artHref: null });
  assert.ok(stats.placed >= 25, `placed ${stats.placed}`);
  assert.ok(stats.forced / stats.placed <= 0.1, `forced: ${stats.forcedLabels}`);
});

test('legend follows the map language and can be overridden per map', () => {
  const world = exampleWorld();
  world.meta.language = 'en';
  assert.match(composeMap(world).svg, /LEGEND</);
  world.meta.legendLabels = { legend: 'Key' };
  assert.match(composeMap(world).svg, /KEY</);
});

test('readStory converts html to text', () => {
  const html = resolve(process.env.WMB_PROJECTS, 'story.html');
  writeFileSync(html, '<html><style>p{}</style><body><h1>Title</h1><p>A &amp; B</p></body></html>');
  const text = readStory(html);
  assert.match(text, /Title/);
  assert.match(text, /A & B/);
  assert.doesNotMatch(text, /p\{\}/);
  assert.match(readStory(resolve(EXAMPLE_DIR, 'story.md')), /Hallund/);
});
