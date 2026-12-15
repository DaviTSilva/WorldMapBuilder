import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mountainGlyphs,
  treeGlyphs,
  symbolsSvg,
  mountainSvg,
  mapSymbolsLayer,
  groundMarksSvg,
} from '../src/render/symbols.mjs';
import { guideSvg, sketchSvg, buildLand } from '../src/render/sketch.mjs';

const square = (x, y, s) => [
  [x - s, y - s],
  [x + s, y - s],
  [x + s, y + s],
  [x - s, y + s],
];

const world = () => ({
  meta: { seed: 3 },
  land: [{ id: 'a', name: 'A', polygon: square(50, 28, 25) }],
  mountains: [
    {
      name: 'High',
      path: [
        [35, 20],
        [45, 18],
        [55, 21],
      ],
      width: 2,
      snow: true,
    },
    {
      name: 'Worn',
      path: [
        [35, 38],
        [42, 37],
      ],
      width: 1,
      kind: 'old',
    },
  ],
  hills: [{ x: 65, y: 38, rx: 2, ry: 1.5 }],
  volcanoes: [{ x: 66, y: 20 }],
  rivers: [
    {
      name: 'R',
      path: [
        [50, 30],
        [60, 31],
        [72, 30],
      ],
    },
  ],
  biomes: [
    { type: 'temperate_forest', polygon: square(62, 31, 6) },
    { type: 'boreal_forest', polygon: square(32, 28, 4) },
  ],
});

test('every range gets mountain symbols, a worn range too, and hills and volcanoes are drawn', () => {
  const glyphs = mountainGlyphs(world());
  const near = (x0, x1, y0, y1) =>
    glyphs.filter(g => g.x >= x0 && g.x <= x1 && g.y >= y0 && g.y <= y1);
  assert.ok(near(33, 57, 15, 24).length >= 10, 'the high range has a row of peaks');
  const worn = near(33, 44, 35, 40);
  assert.ok(worn.length >= 3, 'a small old range is still drawn (it must not vanish)');
  assert.ok(
    worn.every(g => g.worn && !g.snow),
    'worn peaks: low and without snow',
  );
  assert.ok(near(62, 68, 35, 41).some(g => g.kind === 'hill'));
  assert.equal(glyphs.filter(g => g.kind === 'volcano').length, 1);
  assert.ok(
    glyphs.some(g => g.snow),
    'a snowy range has snow caps',
  );
});

test('trees fill forest biomes by kind and stay off the river', () => {
  const trees = treeGlyphs(world());
  const conifers = trees.filter(t => t.kind === 'conifer'),
    broad = trees.filter(t => t.kind === 'broadleaf');
  assert.ok(conifers.length > 40 && broad.length > 60);
  assert.ok(
    conifers.every(t => t.x < 37),
    'conifers only in the taiga',
  );
  // the river runs along y ~ 30-31 between x 56 and 68: no tree sits on it
  const onRiver = broad.filter(t => t.x > 56 && t.x < 68 && Math.abs(t.y - 30.5) < 0.2);
  assert.equal(onRiver.length, 0);
});

test('the painter gets texture only by default; symbols: true paints them in colour and ink', () => {
  const w = world();
  assert.match(sketchSvg(w, { symbols: true }), /url\(#mLit\)/, 'lit mountain face in the sketch');
  assert.doesNotMatch(sketchSvg(w), /url\(#mLit\)/, 'the default sketch is texture only');
  const guide = guideSvg(w, { symbols: true });
  assert.ok(guide.includes(symbolsSvg(w, 'ink').slice(0, 200)), 'guide carries the ink symbols');
  assert.ok(
    !guideSvg(w).includes(symbolsSvg(w, 'ink').slice(0, 200)),
    'the default guide is the coast only',
  );
  const ink = mountainSvg({ kind: 'peak', x: 5, y: 5, h: 2, seed: 0.5 }, 'ink');
  assert.doesNotMatch(ink, /fill="#/, 'ink symbols are lines only');
});

test('the map layer: dark rock and mist where a range asks, ground marks, coast water', () => {
  const w = world();
  w.mountains[0].rock = 'dark';
  w.mountains[0].mist = true;
  w.biomes.push(
    { type: 'tundra', polygon: square(45, 45, 5) },
    { type: 'grassland', polygon: square(25, 45, 5) },
  );
  assert.ok(
    mountainGlyphs(w).some(g => g.dark),
    'a dark range gives dark glyphs',
  );
  const layer = mapSymbolsLayer(w, buildLand(w), '<path d="M0,0"/>');
  assert.match(layer, /url\(#mLitD\)/, 'dark rock faces');
  assert.match(layer, /id="mist"/, 'mist along the misty range');
  assert.ok(
    layer.indexOf('id="mist"') < layer.indexOf('id="relief-symbols"'),
    'mist lies under the peaks',
  );
  assert.match(layer, /id="biome-wash"[^>]*>.*#aaa678/s, 'tundra gets a moss wash');
  assert.match(layer, /id="seaclip"/, 'coast water is clipped to the sea');
  assert.match(layer, /id="coastline"/);
  assert.ok(groundMarksSvg(w).length > 100, 'open ground is drawn with marks');
  w.mountains[0].mist = false;
  assert.doesNotMatch(mapSymbolsLayer(w), /id="mist"/, 'no mist unless asked');
});
