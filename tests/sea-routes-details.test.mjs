import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { validateWorld } from '../src/analysis/validate.mjs';
import { autofix, snapRouteEnds } from '../src/analysis/autofix.mjs';
import { seaFeatureSymbol } from '../src/render/svg.mjs';
import { distToPolyline } from '../src/core/geometry.mjs';
import { normalize } from '../src/core/schema.mjs';

const island = features => ({
  meta: { aspect: '16:9', seed: 4, language: 'en' },
  terrain: {
    masses: [
      {
        id: 'isle',
        name: 'Isle',
        spine: [
          [40, 22],
          [56, 30],
        ],
        width: 16,
        rough: 0.4,
      },
    ],
    features,
  },
});

test('reef belt: gaps false closes every passage but the channel', () => {
  const channel = [
    [64, 26],
    [72, 26],
  ];
  const belt = { type: 'reef_belt', around: 'isle', distance: 2, width: 1, gaps: false };
  const { world: open } = generateTerrain(island([{ ...belt, gaps: undefined }]));
  const { world: shut } = generateTerrain(island([{ ...belt, channel, channelWidth: 1.2 }]));
  const reef = shut.seaFeatures[0];
  assert.ok(reef.polygons.length < open.seaFeatures[0].polygons.length);
  const inChannel = reef.polygons.flat().filter(p => distToPolyline(p, channel) < 0.35);
  assert.equal(inChannel.length, 0, 'nothing grows in the channel');
  assert.deepEqual(validateWorld(shut).errors, []);
});

test('reef belt: a channel that is not a path is a plan error', () => {
  const w = island([{ type: 'reef_belt', around: 'isle', channel: [3, 4] }]);
  assert.ok(validateWorld(normalize(w)).errors.some(e => e.includes('"channel"')));
});

test('trench: drawn as a soft gradient that fades to the sides and the ends', () => {
  const path = Array.from({ length: 21 }, (_, i) => [10 + i, 20 + i * 0.3]);
  const svg = seaFeatureSymbol({ type: 'trench', path, width: 1.4 });
  const strokes = [...svg.matchAll(/stroke-width="([\d.]+)"/g)].map(m => +m[1]);
  const opacity = [...svg.matchAll(/stroke-opacity="([\d.]+)"/g)].map(m => +m[1]);
  assert.ok(strokes.length >= 5, 'several layers');
  assert.ok(
    strokes.every((w, i) => !i || w < strokes[i - 1]),
    'wide outside, narrow inside',
  );
  assert.ok(Math.max(...opacity) <= 0.1, 'each layer is faint');
  const lengths = [...svg.matchAll(/d="([^"]+)"/g)].map(m => m[1].length);
  assert.ok(lengths.at(-1) < lengths[0], 'the dark core is shorter than the halo');
});

const routed = routes =>
  normalize({
    meta: { aspect: '16:9' },
    land: [
      {
        polygon: [
          [10, 10],
          [90, 10],
          [90, 50],
          [10, 50],
        ],
      },
    ],
    cities: [
      { name: 'Alpha', x: 20, y: 20 },
      { name: 'Beta', x: 60, y: 30 },
    ],
    landmarks: [{ name: 'Old Mine', x: 40, y: 40, kind: 'mine' }],
    routes,
  });

test('autofix: route ends join the place they stop short of', () => {
  const w = routed([
    {
      kind: 'road',
      path: [
        [20.5, 20.2],
        [40, 25],
        [58.2, 29],
      ],
    },
    {
      kind: 'rail',
      path: [
        [30, 30],
        [39, 38.6],
      ],
    },
    {
      kind: 'trail',
      path: [
        [0.4, 30],
        [30, 31],
      ],
    },
  ]);
  const changed = snapRouteEnds(w);
  const [road, rail, trail] = w.routes;
  assert.deepEqual(road.path[0], [20, 20], 'a close end is moved onto the city');
  assert.deepEqual(road.path.at(-1), [60, 30], 'a farther end gets a last leg');
  assert.deepEqual(road.path.at(-2), [58.2, 29], 'the drawn course is kept');
  assert.deepEqual(rail.path.at(-1), [40, 40], 'landmarks count as places');
  assert.deepEqual(rail.path[0], [30, 30], 'an end far from every place stays');
  assert.deepEqual(trail.path[0], [0.4, 30], 'an end at the map edge stays');
  assert.equal(changed.length, 2);
  assert.ok(
    autofix(w).notes.every(n => !n.includes('route')),
    'a second pass changes nothing',
  );
});

test('autofix: a route that stops just short of the edge leaves the map', () => {
  const w = routed([
    {
      kind: 'sea',
      path: [
        [70, 30],
        [97.5, 20],
      ],
    },
    {
      kind: 'sea',
      path: [
        [70, 45],
        [90, 45],
      ],
    },
  ]);
  snapRouteEnds(w);
  const [out, inner] = w.routes;
  assert.equal(out.path.at(-1)[0], 100, 'carried on to the edge along its course');
  assert.ok(Math.abs(out.path.at(-1)[1] - 19.09) < 0.01);
  assert.deepEqual(inner.path.at(-1), [90, 45], 'an end far from the edge stays');
});

test('validate: a volcano on a named place is a warning', () => {
  const w = routed([]);
  w.volcanoes = [{ x: 40.2, y: 40.1 }];
  assert.ok(validateWorld(w).warnings.some(m => m.includes('volcano') && m.includes('Old Mine')));
  w.volcanoes = [{ x: 45, y: 45 }];
  assert.ok(!validateWorld(w).warnings.some(m => m.includes('volcano')));
});
