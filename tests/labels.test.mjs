import './helpers.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composeMap } from '../src/render/compose.mjs';
import {
  LabelLayout,
  LABEL_BEND,
  bendLimit,
  bendOk,
  bendOf,
  smoothLabelLine,
  upright,
  pathLabeler,
  labelBoxes,
} from '../src/render/labels.mjs';
import { legendBlock, coverCost, scaleBar } from '../src/render/furniture.mjs';
import { validateWorld, makeLandTest, duplicateNames } from '../src/analysis/validate.mjs';
import { segmentHitsBox } from '../src/core/geometry.mjs';
import { normalize } from '../src/core/schema.mjs';

/** A tight meander: a sine wave with a short wavelength along y = 28. */
const meander = (x0 = 20, x1 = 60, amplitude = 1.4, wavelength = 3) => {
  const pts = [];
  for (let x = x0; x <= x1; x += 0.25)
    pts.push([x, 28 + amplitude * Math.sin((x / wavelength) * 2 * Math.PI)]);
  return pts;
};

/** A neutral test world: one continent with a meandering river, a range and a few names. */
function testWorld() {
  return {
    meta: { title: 'Test Land', language: 'en', aspect: '16:9' },
    land: [
      {
        id: 'main',
        polygon: [
          [10, 8],
          [90, 8],
          [90, 46],
          [10, 46],
        ],
      },
    ],
    nations: [
      {
        id: 'a',
        name: 'Westmark',
        color: '#aa8844',
        polygon: [
          [10, 8],
          [50, 8],
          [50, 46],
          [10, 46],
        ],
      },
      {
        id: 'b',
        name: 'Eastmark',
        color: '#4488aa',
        polygon: [
          [50, 8],
          [90, 8],
          [90, 46],
          [50, 46],
        ],
      },
    ],
    cities: [
      { name: 'Alder', x: 30, y: 20, capital: true, nation: 'a', reason: 'river ford' },
      { name: 'Birch', x: 70, y: 20, capital: true, nation: 'b', reason: 'harbour' },
    ],
    rivers: [{ name: 'Winding River', path: meander() }],
    mountains: [
      {
        name: 'High Downs',
        path: [
          [62, 36],
          [70, 38],
          [80, 37],
        ],
      },
    ],
    regions: [{ name: 'High Downs', x: 71, y: 41 }],
    seas: [
      { name: 'Western Ocean', x: 5, y: 30, size: 'medium', rotation: 90 },
      { name: 'Southern Sea', x: 50, y: 51, size: 'large' },
    ],
  };
}

test('segmentHitsBox: through, beside and inside a box', () => {
  const box = { x0: 0, y0: 0, x1: 2, y1: 1 };
  assert.ok(segmentHitsBox([-1, 0.5], [3, 0.5], box), 'crosses');
  assert.ok(segmentHitsBox([0.5, 0.5], [1, 0.6], box), 'inside');
  assert.ok(!segmentHitsBox([-1, 2], [3, 2], box), 'passes above');
  assert.ok(!segmentHitsBox([3, -1], [4, 3], box), 'passes beside');
});

test('a meander bends far past the limit; its smoothed line does not', () => {
  const raw = meander(20, 35, 0.8, 4);
  assert.ok(bendOf(raw, 0.5).total > LABEL_BEND.total * 3);
  const smooth = smoothLabelLine(raw, 4);
  const bend = bendOf(smooth, 0.5);
  assert.ok(bend.perGlyph <= LABEL_BEND.perGlyph, `per glyph ${bend.perGlyph}`);
  assert.ok(bend.total <= LABEL_BEND.total, `in all ${bend.total}`);
  // the smoothed line still follows the river's course
  assert.ok(smooth.every(p => Math.abs(p[1] - 28) < 1));
});

test('upright: text never runs right to left or top to bottom', () => {
  const ltr = [
    [0, 0],
    [5, 1],
  ];
  assert.deepEqual(upright([...ltr].reverse()), ltr);
  assert.deepEqual(upright(ltr), ltr);
  const down = [
    [0, 0],
    [0.2, 5],
  ];
  assert.deepEqual(upright(down)[0], [0.2, 5], 'a near-vertical name reads upwards');
});

test('a tightly meandering river is named on a smooth or straight upright line', () => {
  const layout = new LabelLayout(100, 56.25);
  const defs = [];
  const label = pathLabeler(layout, defs);
  label(meander(), 'Winding River', 0.8, { ls: 0.04 }, [[0.25, 0.75]], 'river');
  const [placed] = layout.stats.labels;
  assert.equal(placed.kind, 'river');
  assert.ok(placed.straight || bendOk(placed.bend, placed.text));
  assert.ok(placed.line[0][0] < placed.line.at(-1)[0], 'left to right');
  assert.equal(layout.stats.forced, 0);
});

test('a name shared by a region and a range is written once, and check warns', () => {
  const world = testWorld();
  const { svg, stats } = composeMap(world, { artHref: null });
  // labels come in two passes (halos, then letters): count the letters
  const letters = svg.slice(svg.indexOf('<g id="geography-labels"'));
  // a region may be set in capitals
  assert.equal(letters.toUpperCase().split('>HIGH DOWNS<').length - 1, 1, 'written once');
  assert.equal(stats.labels.filter(l => l.text === 'High Downs').length, 1);
  assert.equal(stats.labels.find(l => l.text === 'High Downs').kind, 'region', 'the area keeps it');
  assert.deepEqual(duplicateNames(world), [['High Downs', ['region', 'mountain range']]]);
  assert.ok(validateWorld(world).warnings.some(w => w.includes('"High Downs" is used by')));
});

test('a city-state is not a duplicate name', () => {
  const world = testWorld();
  world.nations[1].name = 'Birch';
  assert.deepEqual(duplicateNames(world), [['High Downs', ['region', 'mountain range']]]);
});

test('the legend avoids the corner of a named sea and no sea name ends under furniture', () => {
  const world = testWorld();
  // a named sea in the bottom-left corner, where the legend used to go
  world.seas.push({ name: 'Corner Bay', x: 8, y: 50, size: 'small' });
  const { stats } = composeMap(world, { artHref: null });
  const legend = stats.furniture.find(f => f.name === 'legend').box;
  assert.ok(legend.x0 > 20 || legend.y1 < 40, `legend at ${JSON.stringify(legend)}`);
  for (const l of stats.labels.filter(l => l.kind === 'sea'))
    for (const f of stats.furniture)
      for (const b of l.boxes)
        assert.ok(
          !(b.x0 < f.box.x1 && b.x1 > f.box.x0 && b.y0 < f.box.y1 && b.y1 > f.box.y0),
          `${l.text} under the ${f.name}`,
        );
});

test('covering a named sea costs more than covering empty sea', () => {
  const world = normalize(testWorld());
  const landTest = makeLandTest(world);
  const overSea = coverCost({ x0: 0, y0: 24, x1: 9, y1: 36 }, world, landTest),
    empty = coverCost({ x0: 0, y0: 0, x1: 9, y1: 7 }, world, landTest);
  assert.ok(overSea > empty + 50, `${overSea} vs ${empty}`);
});

test('the compact legend is smaller than the full one', () => {
  const world = normalize(testWorld());
  const t = key => key;
  const compact = legendBlock(world, { t, hasBorders: true }),
    full = legendBlock(world, { t, hasBorders: true, compact: false });
  assert.ok(compact.w * compact.h < full.w * full.h * 0.6);
});

test('a diagonal name is covered by a row of small boxes, not its bounding box', () => {
  const boxes = labelBoxes([50, 20], 12, 1.4, 45);
  assert.ok(boxes.length > 2);
  const area = boxes.reduce((s, b) => s + (b.x1 - b.x0) * (b.y1 - b.y0), 0);
  assert.ok(area < 12 * 0.71 * 12 * 0.71, 'less than the rotated bounding box');
  assert.equal(
    labelBoxes([50, 20], 12, 1.4, 90)[0].y1 - labelBoxes([50, 20], 12, 1.4, 90)[0].y0,
    12,
  );
});

test('sea and region names keep clear of a current when they can', () => {
  const world = testWorld();
  world.seaFeatures = [
    {
      type: 'current',
      path: [
        [40, 49],
        [50, 51],
        [60, 49],
      ],
    },
  ];
  const { stats } = composeMap(world, { artHref: null });
  const sea = stats.labels.find(l => l.text === 'Southern Sea');
  assert.ok(
    sea.boxes.every(
      b => !segmentHitsBox([40, 49], [50, 51], b) && !segmentHitsBox([50, 51], [60, 49], b),
    ),
  );
});

test('text never overlaps text: crowded places get leader lines, and a name with no clear spot is left out and reported', async () => {
  const { compositionQA } = await import('../src/render/qa.mjs');
  const world = testWorld();
  // a cluster of places one unit apart: there is no room for all their names beside them
  const cx = 40,
    cy = 20;
  world.cities.push(
    ...[0, 1, 2, 3, 4, 5].map(i => ({
      name: `Cluster Town ${i}`,
      x: cx + (i % 3) * 1.1,
      y: cy + Math.floor(i / 3) * 1.1,
    })),
  );
  const { svg, stats } = composeMap(world, { artHref: null });
  const qa = compositionQA(world, stats);
  assert.equal(qa.issues.filter(i => i.check === 'overlapping').length, 0, 'no overlapping text');
  assert.ok(
    stats.labels.some(l => l.leader),
    'at least one crowded name is set away from its place with a leader line',
  );
  assert.match(svg, /stroke="#3a2c1c" stroke-width="0.06"/, 'the leader line is drawn');
  for (const o of stats.omitted)
    assert.ok(qa.issues.some(i => i.check === 'omitted' && i.text.includes(o.text)));
});

test('a short name may bend less than a long one', () => {
  assert.ok(bendLimit('Ash').total < bendLimit('The Long Winding River').total);
  assert.equal(bendLimit('The Long Winding River').total, LABEL_BEND.total);
  assert.ok(!bendOk({ perGlyph: 8, total: 30 }, 'Ash'));
  assert.ok(bendOk({ perGlyph: 8, total: 30 }, 'Riverbend Road'));
});

test('a name on a bending river sits on a near-straight sweep', () => {
  // a quarter circle: the flattest stretch the name fits on, not the hook
  const arc = Array.from({ length: 60 }, (_, i) => {
    const a = (i / 59) * (Math.PI / 2);
    return [40 + 14 * Math.cos(a), 20 + 14 * Math.sin(a)];
  });
  const layout = new LabelLayout(100, 56.25);
  pathLabeler(layout, [])(arc, 'Sedge', 0.8, { ls: 0.04 }, [], 'river');
  const [placed] = layout.stats.labels;
  assert.ok(placed.straight || bendOk(placed.bend, placed.text), JSON.stringify(placed.bend));
});

test('a scale bar shows a round length, and only when the map width is known', () => {
  assert.equal(scaleBar(undefined, 100), null);
  const bar = scaleBar(11000, 100); // 110 km per unit: about 1000 km is an eighth of the map
  const svg = bar.draw(10, 10);
  assert.ok(svg.includes('1\u2009000 km'), 'thin-space thousands');
  assert.match(svg, />500</);
  assert.equal((svg.match(/<rect /g) || []).length, 4);
  assert.ok(Math.abs(bar.w - (1000 / 110 + 2.4)) < 1e-9);
  assert.match(scaleBar(800, 100).draw(0, 0), />100 km</);
});

test('two level names end to end count as one line; stacked or rotated names do not', () => {
  const layout = new LabelLayout(100, 56.25);
  layout.note('The Marsh', 'region', [{ x0: 40, y0: 30, x1: 48, y1: 31.2 }]);
  assert.equal(layout.inLine([{ x0: 48.6, y0: 30.1, x1: 60, y1: 31.1 }]), 1, 'end to end');
  assert.equal(layout.inLine([{ x0: 52, y0: 30.1, x1: 60, y1: 31.1 }]), 0, 'a clear gap');
  assert.equal(layout.inLine([{ x0: 40, y0: 32, x1: 48, y1: 33.2 }]), 0, 'one under the other');
  // a rotated name is a column of small boxes
  const column = [0, 1, 2, 3].map(k => ({ x0: 48.5, y0: 28 + k, x1: 49.5, y1: 29 + k }));
  assert.equal(layout.inLine(column), 0);
});
