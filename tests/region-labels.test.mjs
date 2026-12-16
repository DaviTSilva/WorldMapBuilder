import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellShape, regionAreas, regionType, polygonArea } from '../src/render/areas.mjs';
import { LabelLayout, regionLabel, arcLine, arcBoxes } from '../src/render/labels.mjs';
import { regionOverlaps } from '../src/analysis/validate.mjs';

const THEME = { relief: '#5A3D22', reliefHalo: 'rgba(246,240,228,0.72)' };
const allLand = () => true;
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

test('the shape of an area: size, centre and the way it lies', () => {
  const cells = [];
  for (let y = 0.5; y < 6; y++) for (let x = 0.5; x < 20; x++) cells.push([x, y]);
  const s = cellShape(cells);
  assert.equal(s.area, 120);
  assert.ok(Math.abs(s.cx - 10) < 1e-9 && Math.abs(s.cy - 3) < 1e-9);
  assert.ok(s.major > 3 * s.minor, `${s.major} vs ${s.minor}`);
  assert.ok(Math.abs(s.angle) < 1, `level: ${s.angle}`);
  assert.equal(polygonArea(rect(0, 0, 10, 4), 20, 10).area, 40);
});

test('a region covers its own ellipse, its plan feature, the biome its name names, or what is left', () => {
  const forest = rect(10, 10, 50, 30);
  const biomeOf = p =>
    p[0] > 10 && p[0] < 50 && p[1] > 10 && p[1] < 30 ? 'temperate_forest' : null;
  const implied = name => (/wood|forest/i.test(name) ? ['temperate_forest'] : null);
  const regions = [
    { name: 'Given Plain', x: 80, y: 50, rx: 6, ry: 3 },
    { name: 'Hidden Dale', x: 70, y: 15 },
    { name: 'North Wood', x: 25, y: 15 },
    { name: 'South Wood', x: 25, y: 27 },
    { name: 'The Wilds', x: 10, y: 50 },
  ];
  const features = [
    {
      type: 'valley',
      name: 'Hidden Dale',
      path: [
        [65, 15],
        [75, 15],
      ],
      width: 3,
    },
    { type: 'biome', biome: 'temperate_forest', polygon: forest },
  ];
  const areas = regionAreas(regions, allLand, 100, 60, {
    features,
    biomeOf,
    impliedBiomes: implied,
  });
  assert.deepEqual(
    areas.map(a => a.source),
    ['given', 'plan', 'biome', 'biome', 'shared'],
  );
  // the ellipse: about pi * 6 * 3
  assert.ok(Math.abs(areas[0].area - Math.PI * 18) < 8, `${areas[0].area}`);
  // the valley: its floor and walls, not the land round it
  assert.ok(areas[1].area < 120 && areas[1].has([70, 15]) && !areas[1].has([70, 25]));
  // two woods of one forest share it, each the half nearer its point
  assert.ok(areas[2].has([25, 12]) && !areas[2].has([25, 28]));
  assert.ok(areas[3].has([25, 28]) && !areas[3].has([25, 12]));
  assert.ok(areas[2].area > 300 && areas[3].area > 300);
  // the rest is shared by nearest point, never over land another region names
  assert.ok(!areas[4].has([25, 20]) && areas[4].has([10, 55]));
});

test('a region name is set as large as its area: small italic, medium capitals, large capitals on an arc', () => {
  const small = regionType({ area: 40, major: 8, source: 'plan' }, 'Hidden Dale');
  assert.equal(small.tier, 'small');
  assert.ok(!small.caps && !small.arc);
  const medium = regionType({ area: 150, major: 16, source: 'biome' }, 'Grey Wood');
  assert.equal(medium.tier, 'medium');
  assert.ok(medium.caps && !medium.arc);
  const large = regionType({ area: 900, major: 40, source: 'given' }, 'The Great Forest');
  assert.equal(large.tier, 'large');
  assert.ok(large.caps && large.arc && large.size > medium.size);
  // spaced over about two thirds of the area's long axis, within limits
  const width = 'The Great Forest'.length * large.size * (0.7 + large.ls);
  assert.ok(width > 20 && width < 40, `${width}`);
  assert.ok(
    regionType({ area: 900, major: 40, source: 'given' }, 'X', { maxSize: 1.5 }).size <= 1.5,
  );
  // land only guessed from the gaps between other names is never set large
  assert.notEqual(
    regionType({ area: 900, major: 40, source: 'shared' }, 'The Wilds').tier,
    'large',
  );
  assert.equal(regionType({ area: 100, major: 12, source: 'shared' }, 'The Wilds').tier, 'small');
});

test('a large area is named on a gentle arc, in capitals, and its boxes follow the arc', () => {
  const line = arcLine([50, 30], 20, 0, 1);
  // the middle stands above the ends
  assert.ok(line[8][1] < line[0][1] && line[8][1] < line[16][1]);
  const boxes = arcBoxes([50, 30], 20, 1.5, 0, 1);
  assert.ok(boxes.length > 5);
  assert.ok(boxes[Math.floor(boxes.length / 2)].y0 < boxes[0].y0);

  const cells = [];
  for (let y = 15.5; y < 45; y++) for (let x = 20.5; x < 80; x++) cells.push([x, y]);
  const area = Object.assign(cellShape(cells), { source: 'given' });
  area.has = ([x, y]) => x > 20 && x < 80 && y > 15 && y < 45;
  const layout = new LabelLayout(100, 60);
  const defs = [];
  const svg = regionLabel(layout, { name: 'Great Forest', x: 50, y: 30 }, THEME, { area, defs });
  assert.match(svg, /<textPath[^>]*>.*GREAT FOREST/);
  assert.equal(defs.length, 1);
  assert.equal(layout.stats.labels[0].tier, 'large');

  const small = regionLabel(layout, { name: 'Hidden Dale', x: 50, y: 50 }, THEME, {
    area: Object.assign(cellShape([[50.5, 50.5]]), { source: 'plan', has: () => true }),
    defs,
  });
  assert.match(small, /font-style="italic"[^>]*>Hidden Dale</);
});

test('two region names for much the same land are an error; a small one inside a large one is not', () => {
  const w = {
    regions: [
      { name: 'Desolation', x: 50, y: 20, rx: 8, ry: 6 },
      { name: 'Kingdom Under the Hill', x: 52, y: 19, rx: 6, ry: 5 },
      { name: 'Great Wood', x: 20, y: 30, rx: 15, ry: 12 },
      { name: 'Elf Realm', x: 22, y: 25, rx: 4, ry: 3 },
    ],
  };
  const errors = regionOverlaps(w);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /Desolation.*Kingdom Under the Hill/);
});
