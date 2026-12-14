import './helpers.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compositionQA, formatQA, impliedBiomes, QA_CHECKS } from '../src/render/qa.mjs';
import { composeMap } from '../src/render/compose.mjs';

const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
const square = [
  [10, 10],
  [90, 10],
  [90, 46],
  [10, 46],
];
const baseWorld = () => ({
  meta: { aspect: '16:9' },
  land: [{ id: 'main', polygon: square }],
  nations: [{ id: 'a', name: 'Northland', color: '#888888', polygon: square }],
});
const run = (world, labels, furniture = [], options) =>
  compositionQA(world, { labels, furniture }, options);

test('a clean layout has no issues', () => {
  const qa = run(baseWorld(), [
    { text: 'Northland', kind: 'nation', boxes: [box(40, 20, 60, 24)] },
  ]);
  assert.equal(qa.total, 0);
  assert.deepEqual(Object.keys(qa.counts), Object.keys(QA_CHECKS));
  assert.equal(qa.counts.invisible, null, 'not measured without a painting');
});

test('broken: text on a path bent past the limit (straight labels never count)', () => {
  const qa = run(baseWorld(), [
    { text: 'Twisty', kind: 'river', boxes: [], bend: { perGlyph: 40, total: 120 } },
    { text: 'Calm', kind: 'river', boxes: [], bend: { perGlyph: 5, total: 20 } },
    { text: 'Flat', kind: 'river', boxes: [], bend: { perGlyph: 0, total: 0 }, straight: true },
  ]);
  assert.equal(qa.counts.broken, 1);
  assert.match(qa.issues[0].text, /Twisty/);
});

test('duplicates: one name written twice, whatever its case or accents', () => {
  const qa = run(baseWorld(), [
    { text: 'Grey Hills', kind: 'region', boxes: [box(20, 20, 30, 21)] },
    { text: 'grey hills', kind: 'range', boxes: [box(20, 30, 30, 31)] },
    { text: 'Fjörd', kind: 'sea', boxes: [box(0, 0, 5, 1)] },
    { text: 'Fjord', kind: 'city', boxes: [box(50, 40, 55, 41)] },
  ]);
  assert.equal(qa.counts.duplicates, 2);
});

test('underFurniture and overlapping', () => {
  const qa = run(
    baseWorld(),
    [
      { text: 'Hidden Sea', kind: 'sea', boxes: [box(2, 40, 10, 42)] },
      { text: 'Alpha', kind: 'city', boxes: [box(30, 30, 34, 31)] },
      { text: 'Beta', kind: 'city', boxes: [box(33, 30.5, 37, 31.5)] },
    ],
    [{ name: 'legend', box: box(0, 38, 15, 50) }],
  );
  assert.equal(qa.counts.underFurniture, 1);
  assert.match(qa.issues.find(i => i.check === 'underFurniture').text, /Hidden Sea.*legend/);
  assert.equal(qa.counts.overlapping, 1);
});

test('crossed: a route through a nation name counts; a border at sea does not', () => {
  const world = baseWorld();
  world.routes = [
    {
      kind: 'road',
      name: 'Old Road',
      path: [
        [50, 15],
        [50, 40],
      ],
    },
  ];
  world.borders = [
    [
      [0, 5],
      [8, 5],
    ],
  ];
  const qa = run(world, [
    { text: 'Northland', kind: 'nation', boxes: [box(45, 25, 55, 28)] },
    { text: 'Cold Sea', kind: 'sea', boxes: [box(2, 4, 8, 6)] },
  ]);
  assert.equal(qa.counts.crossed, 1);
  assert.match(qa.issues[0].text, /road "Old Road" crosses the nation name "Northland"/);
});

test('routeEnds: an end 1 unit short of a city fails, one on the city or at the map edge passes', () => {
  const world = baseWorld();
  world.cities = [
    { name: 'Port', x: 20, y: 20 },
    { name: 'Mine Town', x: 40, y: 20 },
  ];
  world.routes = [
    {
      kind: 'rail',
      path: [
        [20.1, 20],
        [39, 20],
      ],
    },
    {
      kind: 'sea',
      path: [
        [0.5, 20],
        [19.9, 20.1],
      ],
    },
  ];
  const qa = run(world, []);
  assert.equal(qa.counts.routeEnds, 1);
  assert.match(qa.issues[0].text, /1\.00 u from Mine Town/);
});

test('regionBiome: a forest name over desert fails, over forest passes', () => {
  assert.deepEqual(impliedBiomes('Floresta Negra').slice(0, 1), ['temperate_forest']);
  assert.equal(impliedBiomes('Grey Hills'), null);
  const world = baseWorld();
  world.biomes = [
    {
      type: 'desert',
      polygon: [
        [10, 10],
        [50, 10],
        [50, 46],
        [10, 46],
      ],
    },
    {
      type: 'tropical_forest',
      polygon: [
        [50, 10],
        [90, 10],
        [90, 46],
        [50, 46],
      ],
    },
  ];
  const qa = run(world, [
    { text: 'Deep Jungle', kind: 'region', boxes: [box(20, 20, 30, 21)] },
    { text: 'Green Forest', kind: 'region', boxes: [box(60, 20, 70, 21)] },
  ]);
  assert.equal(qa.counts.regionBiome, 1);
  assert.match(qa.issues[0].text, /Deep Jungle.*desert/);
});

test('invisible: a lake painted as land fails, one painted as water passes', () => {
  const world = baseWorld();
  world.lakes = [
    { name: 'Dry Lake', x: 30, y: 30, rx: 2, ry: 1.5 },
    { name: 'Blue Lake', x: 60, y: 30, rx: 2, ry: 1.5 },
  ];
  // a painting 100 x 56 cells: sea is blue, land is tan, and only Blue Lake is painted as water
  const w = 100,
    h = 56,
    data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const px = x + 0.5,
        py = (y + 0.5) * (56.25 / h);
      const land = px > 10 && px < 90 && py > 10 && py < 46;
      const lake = ((px - 60) / 2) ** 2 + ((py - 30) / 1.5) ** 2 <= 1;
      const [r, g, b] = land && !lake ? [200, 180, 130] : [40, 80, 140];
      data.set([r, g, b, 255], (y * w + x) * 4);
    }
  const qa = run(world, [], [], { grid: { w, h, data } });
  assert.equal(qa.counts.invisible, 1);
  assert.match(qa.issues[0].text, /Dry Lake/);
});

test('the composer records what the QA needs, and the report prints every check', () => {
  const world = baseWorld();
  world.cities = [{ name: 'Capital', x: 50, y: 28, capital: true, nation: 'a' }];
  world.seas = [{ name: 'Outer Sea', x: 50, y: 5 }];
  const { stats } = composeMap(world, { artHref: null });
  assert.ok(stats.labels.some(l => l.kind === 'sea' && l.boxes.length));
  assert.deepEqual(stats.furniture.map(f => f.name).sort(), ['compass', 'legend', 'title']);
  const report = formatQA(compositionQA(world, stats));
  for (const description of Object.values(QA_CHECKS)) assert.ok(report.includes(description));
});
