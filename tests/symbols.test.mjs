import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mountainGlyphs,
  treeGlyphs,
  symbolsSvg,
  mountainSvg,
  treeSvg,
  mapSymbolsLayer,
  groundMarksSvg,
  riverMouths,
  lakeShape,
  lakeSvg,
  escarpmentSvg,
  facing,
} from '../src/render/symbols.mjs';
import { distToPolyline } from '../src/core/geometry.mjs';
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
    conifers.filter(t => t.x < 37).length > conifers.length * 0.75,
    'conifers mostly in the taiga (a few mix into the broadleaf forest)',
  );
  // no tree stands on the river
  const river = world().rivers[0].path;
  const onRiver = trees.filter(t => distToPolyline([t.x, t.y], river) < 0.3);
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

test('rivers flow into the sea: clipped to the land, the coastline opened at the mouth', () => {
  const w = world();
  w.rivers.push({
    name: 'Out',
    path: [
      [60, 40],
      [70, 50],
      [80, 60],
    ],
    major: true,
  });
  const mouths = riverMouths(w);
  assert.equal(mouths.length, 1, 'only the river that leaves the land has a mouth');
  assert.ok(Math.abs(mouths[0].x - 73) < 0.5 && Math.abs(mouths[0].y - 53) < 0.5);
  const layer = mapSymbolsLayer(w, buildLand(w), '<path d="M0,0"/>');
  assert.match(layer, /id="water-lines" clip-path="url\(#landclip\)"/);
  assert.match(layer, /<mask id="mouths"[^]*<circle cx="73/);
  assert.ok(
    layer.indexOf('id="coastline"') < layer.indexOf('id="relief-symbols"'),
    'symbols are drawn over the coastline',
  );
});

test('no mountain symbol sits on a river: the river runs between the peaks', () => {
  const w = world();
  const crossing = {
    name: 'Cross',
    path: [
      [45, 10],
      [45, 26],
    ],
  };
  const without = mountainGlyphs(w);
  const glyphs = mountainGlyphs({ ...w, rivers: [...w.rivers, crossing] });
  assert.ok(glyphs.length < without.length, 'peaks on the river are left out');
  assert.ok(
    glyphs.filter(g => g.kind === 'peak').every(g => Math.abs(g.x - 45) > 0.2),
    'no peak centred on the river',
  );
});

test('names keep their halo without washing out rivers: halos first, rivers again, then letters', async () => {
  const { composeMap } = await import('../src/render/compose.mjs');
  const { readFileSync } = await import('node:fs');
  const ex = JSON.parse(readFileSync(new URL('../examples/vesper/world.json', import.meta.url)));
  const { svg } = composeMap(ex, { artHref: null });
  const halos = svg.indexOf('id="label-halos"'),
    rivers = svg.indexOf('id="rivers-over-halos"'),
    letters = svg.indexOf('id="geography-labels"');
  assert.ok(halos > 0 && halos < rivers && rivers < letters);
  const lettersPart = svg.slice(letters, svg.indexOf('</g>', svg.indexOf('id="cities"')));
  assert.doesNotMatch(lettersPart, /paint-order="stroke"/, 'letters carry no halo of their own');
});

test('lakes have an irregular shore, shallows, water lines; a salt lake sits in a crust', () => {
  const lake = { name: 'L', x: 50, y: 30, rx: 2, ry: 1.2 };
  const shore = lakeShape(lake);
  const radii = shore.map(([x, y]) => Math.hypot((x - 50) / 2, (y - 30) / 1.2));
  assert.ok(Math.max(...radii) - Math.min(...radii) > 0.15, 'not an ellipse');
  assert.deepEqual(lakeShape(lake), shore, 'the same lake always has the same shore');
  const svg = lakeSvg(lake);
  assert.doesNotMatch(svg, /<ellipse/);
  assert.match(svg, /stroke-dasharray/, 'water lines along the shore');
  assert.match(lakeSvg({ ...lake, salt: true }), /#efe9da/, 'salt crust');
});

test('symbols on a small island fit it; a volcano island keeps its volcano, drawn small', () => {
  const w = world();
  w.land.push({ id: 'isle', polygon: square(90, 10, 0.8) });
  w.volcanoes.push({ x: 90, y: 10 });
  const v = mountainGlyphs(w).find(g => g.kind === 'volcano' && g.x === 90);
  assert.ok(v, 'the volcano stays');
  assert.ok(v.h <= 1.6 * 0.42 + 0.46, `drawn small (${v.h})`);
  w.biomes.push({ type: 'temperate_forest', polygon: square(90, 10, 0.8) });
  const trees = treeGlyphs(w).filter(t => Math.abs(t.x - 90) < 1 && Math.abs(t.y - 10) < 1);
  assert.ok(
    trees.every(t => t.s <= 1.6 * 0.14 + 1e-9),
    'trees scaled to the island',
  );
});

test('symbols vary: several mountain silhouettes, tree builds, mixed stands', () => {
  const w = world();
  const shapes = new Set(
    mountainGlyphs(w)
      .filter(g => g.kind === 'peak' && !g.worn)
      .map(
        g =>
          mountainSvg(g, 'ink')
            .match(/<polyline points="([^"]*)"/)[1]
            .split(' ').length,
      ),
  );
  assert.ok(shapes.size >= 3, `silhouettes with different outlines (${[...shapes]})`);
  const trees = treeGlyphs(w);
  const crowns = new Set(
    trees.map(t => treeSvg(t, 'ink').match(/ d="[^"]*?([CAa])/)?.[1] ?? 'polygon'),
  );
  assert.ok(crowns.size >= 2, 'more than one crown build');
  assert.equal(
    new Set(trees.map(t => treeSvg(t, 'ink'))).size,
    trees.length,
    'every tree has its own shape',
  );
  assert.ok(
    trees.some(t => t.kind === 'conifer' && t.x > 50),
    'a few conifers in the broadleaf forest',
  );
});

test('landmark icons are distinct and thematic (pickaxes for a mine, swords for a battle)', async () => {
  const { landmarkSymbol, LANDMARK_KINDS } = await import('../src/render/svg.mjs');
  const icons = LANDMARK_KINDS.map(k => landmarkSymbol(k, 0, 0));
  assert.equal(new Set(icons).size, LANDMARK_KINDS.length, 'one icon per kind');
  assert.notEqual(landmarkSymbol('mine', 0, 0), landmarkSymbol('battle', 0, 0));
  assert.match(landmarkSymbol('mine', 0, 0), /#7a5232/, 'wooden pick handle');
  assert.match(landmarkSymbol('battle', 0, 0), /#8e2016/, 'red sword hilts');
  assert.match(landmarkSymbol('mine', 5, 5), /stroke="#fff"/, 'white outline under the icon');
});

test('snow stays inside the peak, shaded on the dark face, and its depth varies', () => {
  const svgs = [0.07, 0.31, 0.55, 0.79].map(seed =>
    mountainSvg({ kind: 'peak', x: 5, y: 5, h: 2, seed, snow: true }, 'map'),
  );
  assert.ok(
    svgs.every(s => s.includes('#a9b6c4')),
    'snow in shadow is blue-grey',
  );
  const lowest = s =>
    Math.max(
      ...[...s.matchAll(/<polygon points="([^"]*)" fill="#f4f6f8"/g)].flatMap(m =>
        m[1].split(' ').map(p => +p.split(',')[1]),
      ),
    );
  assert.ok(new Set(svgs.map(lowest).map(v => v.toFixed(2))).size >= 3, 'snow lines differ');
  assert.ok(
    svgs.every(s => lowest(s) < 5 - 2 * 0.5),
    'snow stays on the upper half',
  );
});

test('an escarpment is a cliff line with hachures toward its face, and no peaks', () => {
  const esc = {
    meta: { seed: 2 },
    mountains: [
      {
        kind: 'escarpment',
        face: 's',
        width: 1,
        path: [
          [10, 20],
          [20, 20],
          [30, 20],
        ],
      },
    ],
  };
  assert.equal(mountainGlyphs(esc).length, 0, 'no peaks along a cliff');
  const svg = escarpmentSvg(esc);
  assert.match(svg, /<g id="escarpments"/);
  // every hachure tip lies below the edge (south, +y)
  const ticks = svg.match(/<path d="(M[^"]+)" fill="#5a4530"/)[1];
  const ys = [...ticks.matchAll(/L([\d.]+),([\d.]+) L/g)].map(m => +m[2]);
  assert.ok(ys.length > 20 && ys.every(y => y > 20.1), 'tips hang toward the face');
  assert.equal(
    escarpmentSvg({
      mountains: [
        {
          kind: 'old',
          path: [
            [0, 0],
            [5, 0],
          ],
        },
      ],
    }),
    '',
  );
  assert.deepEqual(facing('e'), [1, 0]);
  assert.ok(Math.abs(facing('nw')[0] + Math.SQRT1_2) < 1e-9 && facing('nw')[1] < 0);
});

test('the coast is echoed out at sea by fading lines, unless the world turns them off', () => {
  const w = world();
  const land = buildLand(w);
  const layer = mapSymbolsLayer(w, land, '<path d="M0,0"/>');
  assert.match(layer, /<g id="coast-ripples" clip-path="url\(#seaclip\)"/);
  const mask = layer.match(/<mask id="ripplemask"[\s\S]*?<\/mask>/)[0];
  assert.equal((mask.match(/stroke="#000"/g) || []).length, 4, 'four rings');
  const off = mapSymbolsLayer(
    { ...w, meta: { ...w.meta, ripples: false } },
    land,
    '<path d="M0,0"/>',
  );
  assert.doesNotMatch(off, /coast-ripples/);
});
