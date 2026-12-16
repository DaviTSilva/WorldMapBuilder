import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EXAMPLE_DIR, exampleWorld } from './helpers.mjs';
import { Project } from '../src/core/project.mjs';
import { readStory } from '../src/core/story.mjs';
import { buildSketch } from '../src/render/sketch.mjs';
import { compose, composeMap, neatline } from '../src/render/compose.mjs';
import { svgToPng } from '../src/render/raster.mjs';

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

test('routes and landmarks are drawn, listed in the legend and rasterise', () => {
  const world = exampleWorld();
  world.routes.push({
    kind: 'rail',
    path: [
      [45, 14],
      [57, 31.4],
    ],
  });
  const { svg } = composeMap(world);
  const png = resolve(process.env.WMB_PROJECTS, 'routes.png');
  svgToPng(svg, png, { width: 400 }); // resvg rejects malformed SVG (e.g. a duplicated attribute)
  assert.ok(existsSync(png));
  assert.match(svg, /<g id="routes"[^>]*><polyline/);
  assert.match(svg, /Minas de Prata/);
  for (const row of ['Rota marítima', 'Trilha', 'Mina', 'Campo de batalha'])
    assert.ok(svg.includes(row), row);
});

test('legend follows the map language and can be overridden per map', () => {
  const world = exampleWorld();
  world.meta.language = 'en';
  assert.match(composeMap(world).svg, /LEGEND</);
  world.meta.legendLabels = { legend: 'Key' };
  assert.match(composeMap(world).svg, /KEY</);
});

test('readStory converts html to text', async () => {
  const html = resolve(process.env.WMB_PROJECTS, 'story.html');
  writeFileSync(html, '<html><style>p{}</style><body><h1>Title</h1><p>A &amp; B</p></body></html>');
  const text = await readStory(html);
  assert.match(text, /Title/);
  assert.match(text, /A & B/);
  assert.doesNotMatch(text, /p\{\}/);
  assert.match(await readStory(resolve(EXAMPLE_DIR, 'story.md')), /Hallund/);
});

test('the frame is a graduated border inside the label margin', () => {
  const svg = neatline(100, 56.25, {});
  assert.match(svg, /^<g id="neatline">/);
  assert.equal((svg.match(/<rect /g) || []).length, 4);
  assert.match(svg, /stroke-dasharray="2 2"/, 'alternating segments');
  for (const m of svg.matchAll(/x="([\d.]+)"/g)) assert.ok(+m[1] < 0.4, 'within the 0.4 margin');
});

test('a map without nations names its islands; a sea label gives way to a shoal of the same name', () => {
  const world = exampleWorld();
  world.nations = [];
  for (const c of world.cities) delete c.nation;
  const sea = world.seas[1];
  world.seaFeatures = [
    {
      type: 'shoal',
      name: sea.name,
      polygons: [
        [
          [sea.x - 1, sea.y - 0.6],
          [sea.x + 1, sea.y - 0.6],
          [sea.x + 1, sea.y + 0.6],
          [sea.x - 1, sea.y + 0.6],
        ],
      ],
    },
  ];
  const count = w => composeMap(w, { artHref: null }).svg.split(`>${sea.name}<`).length - 1;
  const { svg } = composeMap(world, { artHref: null });
  // an island is named like a region, in capitals when it is large
  for (const land of world.land)
    assert.ok(svg.toUpperCase().includes(`>${land.name.toUpperCase()}<`), land.name);
  // the name is drawn exactly as often as when the shoal alone carries it (halo passes included)
  assert.equal(count(world), count({ ...world, seas: world.seas.filter(s => s !== sea) }));
});
