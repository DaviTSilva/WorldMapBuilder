import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTerrain, FEATURE_TYPES } from '../src/terrain/plan.mjs';
import { validateWorld } from '../src/analysis/validate.mjs';
import { exampleWorld, PLAN } from './helpers.mjs';

test('a well-formed plan has no errors', () => {
  assert.deepEqual(validateTerrain({ meta: { aspect: '16:9' }, terrain: PLAN }).errors, []);
});

test('unknown feature types and broken references are errors, not silently dropped', () => {
  const plan = structuredClone(PLAN);
  plan.features.push({ type: 'volcano_field', at: [10, 10] });
  plan.features.push({ type: 'delta', river: 'Nowhere' });
  plan.features.push({ type: 'reef_belt', around: 'ghost' });
  plan.masses[0].width = [10, 10];
  const { errors } = validateTerrain({ meta: { aspect: '16:9' }, terrain: plan });
  assert.equal(errors.length, 4, errors.join('\n'));
  assert.match(errors.join('\n'), /unknown feature type.*isthmus/);
  assert.ok(Object.keys(FEATURE_TYPES).length >= 10);
});

test('the validator reports plan errors and worlds without a plan are untouched', () => {
  const world = exampleWorld();
  const before = validateWorld(world).errors.length;
  world.terrain = { masses: [] };
  assert.ok(validateWorld(world).errors.some(e => e.includes('terrain.masses is empty')));
  delete world.terrain;
  assert.equal(validateWorld(world).errors.length, before);
});
