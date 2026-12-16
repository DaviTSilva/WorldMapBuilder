import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { validateTerrain } from '../src/terrain/plan.mjs';
import { validateWorld, placeSettings } from '../src/analysis/validate.mjs';
import { mountainGlyphs } from '../src/render/symbols.mjs';
import { impliedBiomes } from '../src/core/biome-names.mjs';
import { pointInPoly } from '../src/core/geometry.mjs';

// A wide land with a lone mountain, a long lake, a hidden valley and two towns in a wet forest climate.
const plan = extra => ({
  meta: { aspect: '16:9', seed: 11 },
  terrain: {
    masses: [
      {
        id: 'land',
        spine: [
          [-5, 28],
          [105, 28],
        ],
        width: 80,
        rough: 0.2,
      },
    ],
    ranges: [],
    rivers: [{ name: 'Running', source: [70, 20], mouth: [70, 60] }],
    features: [
      { type: 'peak', name: 'The Lonely Mountain', at: [70, 16], size: 2.5, height: 1, snow: true },
      { type: 'lake', name: 'Long Lake', at: [68, 34], rx: 1.5, ry: 4.5 },
      {
        type: 'valley',
        name: 'Hidden Dale',
        path: [
          [20, 20],
          [26, 24],
        ],
        width: 4,
      },
    ],
    climate: { latTop: 55, latBottom: 45 },
    ...extra,
  },
  cities: [
    { name: 'Dale Hall', x: 23, y: 22, setting: 'valley', reason: 'hidden' },
    { name: 'Lake Town', x: 68, y: 33, setting: 'lake', reason: 'on stilts' },
    { name: 'Field Town', x: 40, y: 40, reason: 'farms' },
  ],
});

test('a lone peak is one mountain: high ground, one great glyph, no range', () => {
  const { world: w, field } = generateTerrain(plan());
  const peak = w.hills.find(h => h.peak);
  assert.equal(peak.name, 'The Lonely Mountain');
  const at = Math.floor(16 / field.cell) * field.w + Math.floor(70 / field.cell);
  const far = Math.floor(16 / field.cell) * field.w + Math.floor(80 / field.cell);
  assert.ok(field.elev[at] > field.elev[far] + 0.5, 'the peak rises over the land round it');
  const near = mountainGlyphs(w).filter(g => Math.hypot(g.x - 70, g.y - 16) < 6);
  assert.equal(near.length, 1, 'one glyph, even where a river rises on its flank');
  assert.ok(near[0].h > 2.5 && near[0].snow);
});

test('a long lake keeps the shape the plan gives it; a valley sinks between two walls', () => {
  const { world: w, field } = generateTerrain(plan());
  const lake = w.lakes.find(l => l.name === 'Long Lake');
  assert.deepEqual([lake.rx, lake.ry], [1.5, 4.5]);
  const walls = w.mountains.filter(m => m.kind === 'old' && !m.name);
  assert.equal(walls.length, 2, 'a wall on each side of the floor');
  const cell = ([x, y]) => Math.floor(y / field.cell) * field.w + Math.floor(x / field.cell);
  const floor = field.elev[cell([23, 22])];
  const wall = Math.max(...walls.map(m => field.elev[cell(m.path[2])]));
  assert.ok(wall > floor + 0.3, `walls ${wall.toFixed(2)} over the floor ${floor.toFixed(2)}`);
});

test('settled land is farmed, unless the story keeps the town in the forest', () => {
  const wet = plan();
  wet.cities.push({ name: 'Wood Hall', x: 30, y: 45, setting: 'forest', reason: 'elves' });
  // forest everywhere, as the plan of a wet land would force it
  wet.terrain.features.push({
    type: 'biome',
    biome: 'temperate_forest',
    polygon: [
      [0, 0],
      [100, 0],
      [100, 56],
      [0, 56],
    ],
  });
  const { world: w } = generateTerrain(wet);
  const biomeAt = p => [...w.biomes].reverse().find(b => pointInPoly(p, b.polygon))?.type ?? 'none';
  assert.equal(biomeAt([40, 40]), 'farmland');
  assert.match(biomeAt([30, 45]), /forest/);
});

test('the story names say what to check: a lone range and a round long lake are plan errors', () => {
  const bad = plan({
    ranges: [
      {
        name: 'Lonely Mountain',
        spine: [
          [60, 16],
          [80, 16],
        ],
      },
    ],
  });
  bad.terrain.features[1] = { type: 'lake', name: 'Long Lake', at: [68, 34], size: 3 };
  const { errors } = validateTerrain(bad);
  assert.ok(errors.some(e => /"Lonely Mountain": the name says it stands alone/.test(e)));
  assert.ok(errors.some(e => /peak "The Lonely Mountain" is meant to stand alone/.test(e)));
  assert.ok(errors.some(e => /lake "Long Lake": the name says it is long/.test(e)));
  assert.deepEqual(validateTerrain(plan()).errors, []);
});

test('a place set in a valley or on a lake is checked against the map', () => {
  const { world: w } = generateTerrain(plan());
  assert.deepEqual(placeSettings(w), []);
  w.cities[0].x = 45; // out of its valley
  w.cities[1].x = 80; // off its lake
  const msgs = placeSettings(w);
  assert.match(msgs[0], /the story puts "Dale Hall" in a valley.*"valley" feature/);
  assert.match(msgs[1], /the story puts "Lake Town" on a lake.*inside the lake/);
  assert.ok(validateWorld(w).errors.some(e => e.includes('Dale Hall')));
});

test('on a journey map a one-town "nation" is an error; a political map keeps its city-states', () => {
  const { world: w } = generateTerrain(plan());
  const square = [
    [0, 0],
    [100, 0],
    [100, 56.25],
    [0, 56.25],
  ];
  w.nations = [{ id: 'hall', name: 'Dale Hall', color: '#88aa66', polygon: square }];
  w.cities[0].nation = 'hall';
  const journey = { ...w, meta: { ...w.meta, mapFocus: 'journey' } };
  assert.ok(
    validateWorld(journey).errors.some(e => /nation "Dale Hall" holds 1 settlement/.test(e)),
  );
  assert.ok(!validateWorld(w).errors.some(e => /holds 1 settlement/.test(e)));
});

test('names that say desolation, heath or fields imply their land', () => {
  assert.ok(impliedBiomes('Desolação do Dragão').includes('badlands'));
  assert.ok(impliedBiomes('Charneca Gelada').includes('tundra'));
  assert.ok(impliedBiomes('Campos do Sul').includes('farmland'));
});

test('autofix: landmarks heaped on a town move out; a road that stops short runs on to the river', async () => {
  const { spreadLandmarks, snapRouteEnds } = await import('../src/analysis/autofix.mjs');
  const w = {
    meta: { aspect: '16:9' },
    cities: [{ name: 'Lake Town', x: 50, y: 30 }],
    landmarks: [
      { name: 'Bridge', x: 50.3, y: 30 },
      { name: 'Wreck', x: 50.3, y: 30.1 },
    ],
    rivers: [
      {
        name: 'Running',
        path: [
          [80, 10],
          [80, 50],
        ],
      },
    ],
    routes: [
      {
        name: 'Forest Road',
        kind: 'road',
        path: [
          [50, 30],
          [60, 30],
          [74, 30],
        ],
      },
    ],
  };
  assert.deepEqual(spreadLandmarks(w).sort(), ['Bridge', 'Wreck']);
  for (const l of w.landmarks) assert.ok(Math.hypot(l.x - 50, l.y - 30) >= 1.4);
  assert.ok(
    Math.hypot(w.landmarks[0].x - w.landmarks[1].x, w.landmarks[0].y - w.landmarks[1].y) >= 1.1,
  );
  snapRouteEnds(w);
  assert.deepEqual(w.routes[0].path.at(-1), [80, 30], 'it reaches the river ahead of it');
});
