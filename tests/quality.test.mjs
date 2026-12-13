import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { measure, compare } from '../src/analysis/quality.mjs';

const EXAMPLES = resolve(import.meta.dirname, '..', 'examples');
const baseline = JSON.parse(
  readFileSync(resolve(import.meta.dirname, 'quality-baseline.json'), 'utf8'),
);

for (const name of readdirSync(EXAMPLES)) {
  const file = resolve(EXAMPLES, name, 'world.json');
  if (!existsSync(file)) continue;
  test(`quality gate: ${name} is no worse than the baseline`, () => {
    assert.ok(baseline[name], `no baseline for ${name}: run npm run quality -- --write`);
    const worse = compare(baseline[name], measure(JSON.parse(readFileSync(file, 'utf8'))));
    assert.deepEqual(
      worse,
      [],
      worse.map(w => `${w.key} ${w.before} -> ${w.after}`).join('; ') +
        ' (if this is intended, refresh with npm run quality -- --write and say why in the PR)',
    );
  });
}

test('compare flags only moves in the wrong direction beyond tolerance', () => {
  const before = { errors: 0, riverSinuosity: 1.3, canopyCover: 70, coastStraightRun: 5 };
  assert.deepEqual(compare(before, { ...before, riverSinuosity: 1.5, coastStraightRun: 5.2 }), []);
  assert.deepEqual(
    compare(before, { ...before, errors: 1, canopyCover: 60 }).map(w => w.key),
    ['errors', 'canopyCover'],
  );
  assert.deepEqual(
    compare(before, { errors: 0, canopyCover: 70, coastStraightRun: 5 }).map(w => w.key),
    ['riverSinuosity'],
    'a criterion that stops being measurable is a regression',
  );
});
