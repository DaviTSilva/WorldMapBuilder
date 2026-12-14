import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTerrain } from '../src/terrain/generate.mjs';
import { climateField } from '../src/terrain/climate.mjs';
import { validateTerrain } from '../src/terrain/plan.mjs';
import { composeSvg } from '../src/render/compose.mjs';

// a continent in the trade winds (latitude 18-30): trades blow from the east
const plan = features => ({
  masses: [
    {
      id: 'main',
      spine: [
        [25, 28],
        [75, 28],
      ],
      width: 36,
      rough: 0.3,
    },
  ],
  climate: { latTop: 30, latBottom: 18 },
  features,
});
const F = { W: 100, H: 56.25 };
const meanRain = (field, rain, x0, x1) => {
  let s = 0,
    n = 0;
  for (let i = 0; i < field.w * field.h; i++) {
    const [x, y] = field.point(i);
    if (field.land[i] > 0 && x >= x0 && x < x1 && y > 18 && y < 38) [s, n] = [s + rain[i], n + 1];
  }
  return s / n;
};

test('trade winds: the windward (east) coast is wetter than the lee (west) coast', () => {
  const p = plan([]);
  const { field } = generateTerrain({ meta: { seed: 2 }, terrain: p });
  const { rain } = climateField(field, p, F, 2);
  const east = meanRain(field, rain, 80, 90),
    west = meanRain(field, rain, 10, 20);
  assert.ok(east > west * 1.4, `east ${east.toFixed(2)} vs west ${west.toFixed(2)}`);
});

test('a cold current dries the coast it passes; a warm one wets it', () => {
  const coast = [
    [88, 10],
    [92, 28],
    [88, 46],
  ];
  const run = temperature => {
    const p = plan([{ type: 'current', path: coast, temperature }]);
    const { field } = generateTerrain({ meta: { seed: 2 }, terrain: p });
    return meanRain(field, climateField(field, p, F, 2).rain, 86, 93);
  };
  const none = run(undefined),
    cold = run('cold'),
    warm = run('warm');
  assert.ok(cold < none * 0.75, `cold ${cold.toFixed(2)} vs none ${none.toFixed(2)}`);
  assert.ok(warm > none, `warm ${warm.toFixed(2)} vs none ${none.toFixed(2)}`);
  const bad = { terrain: plan([{ type: 'current', path: coast, temperature: 'hot' }]) };
  assert.ok(validateTerrain(bad).errors.some(e => /cold" or "warm/.test(e)));
});

test('warm and cold currents are told apart on the map and in the legend', () => {
  const { world } = generateTerrain({
    meta: { seed: 2, language: 'pt' },
    terrain: plan([
      {
        type: 'current',
        path: [
          [2, 10],
          [2, 45],
        ],
        temperature: 'cold',
      },
      {
        type: 'current',
        path: [
          [98, 45],
          [98, 10],
        ],
        temperature: 'warm',
      },
    ]),
  });
  const svg = composeSvg(world, { artHref: null });
  assert.ok(svg.includes('>Corrente fria</text>') && svg.includes('>Corrente quente</text>'));
  assert.ok(svg.includes('#a9dcff') && svg.includes('#ffb49a'));
});
