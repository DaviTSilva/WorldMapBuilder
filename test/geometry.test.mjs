import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pointInPoly,
  polyArea,
  selfIntersection,
  roughen,
  resample,
  pathLength,
  pointAlong,
  deriveBorders,
  horizontalRun,
} from '../src/core/geometry.mjs';

const square = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
];

test('pointInPoly and polyArea on a square', () => {
  assert.equal(pointInPoly([5, 5], square), true);
  assert.equal(pointInPoly([15, 5], square), false);
  assert.equal(polyArea(square), 100);
});

test('selfIntersection finds a bow-tie and accepts a simple polygon', () => {
  assert.equal(selfIntersection(square), null);
  const bowTie = [
    [0, 0],
    [10, 10],
    [10, 0],
    [0, 10],
  ];
  assert.notEqual(selfIntersection(bowTie), null);
});

test('roughen is deterministic and keeps edges on the map frame straight', () => {
  const touchingFrame = [
    [0, 10],
    [0, 40],
    [30, 40],
    [30, 10],
  ];
  const a = roughen(touchingFrame, { seed: 3 });
  const b = roughen(touchingFrame, { seed: 3 });
  assert.deepEqual(a, b);
  assert.ok(a.length > touchingFrame.length, 'inland edges gain vertices');
  const onLeftFrame = a.filter(p => p[0] === 0);
  assert.equal(onLeftFrame.length, 2, 'the frame edge is not displaced');
});

test('resample spaces points evenly; pointAlong interpolates', () => {
  const line = [
    [0, 0],
    [10, 0],
  ];
  assert.equal(resample(line, 2.5).length, 5);
  assert.equal(pathLength(line), 10);
  assert.deepEqual(pointAlong(line, 0.25).p, [2.5, 0]);
});

test('deriveBorders chains the edge shared by two neighbours into one line', () => {
  const west = {
    id: 'w',
    polygon: [
      [0, 0],
      [5, 0],
      [5, 5],
      [5, 10],
      [0, 10],
    ],
  };
  const east = {
    id: 'e',
    polygon: [
      [5, 0],
      [10, 0],
      [10, 10],
      [5, 10],
      [5, 5],
    ],
  };
  const borders = deriveBorders([west, east]);
  assert.equal(borders.length, 1);
  assert.deepEqual([borders[0].a, borders[0].b], ['w', 'e']);
  const xs = new Set(borders[0].line.map(p => p[0]));
  assert.deepEqual([...xs], [5]);
  assert.equal(borders[0].line.length, 3);
});

test('horizontalRun measures the free width around a point', () => {
  const run = horizontalRun([5, 5], p => pointInPoly(p, square), 60, 0.5);
  assert.ok(run.width >= 9 && run.width <= 10);
});
