import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftGraph, refineGraph, DEPTH } from '../src/paint/workflows.mjs';

const world = { meta: { aspect: '16:9' }, land: [] };
const style = {
  positive: 'map',
  common: { negative: 'text', sampler: 'dpmpp_2m', scheduler: 'karras' },
  strength: 0.8,
  endPercent: 0.9,
  steps: 20,
  cfg: 6,
  denoise: 0.6,
};
const cfg = { checkpoint: 'sdxl.safetensors', controlnet: 'union.safetensors' };

test('with a depth image the sampler is conditioned on lineart and then depth', () => {
  const g = draftGraph({
    cfg,
    style,
    world,
    sketchName: 's',
    guideName: 'g',
    depthName: 'd',
    seed: 1,
  });
  assert.equal(g.cnDepthType.inputs.type, 'depth');
  assert.deepEqual(g.cond.inputs.positive, ['cn', 0]); // depth is applied on top of lineart
  assert.deepEqual(g.sample.inputs.positive, ['cond', 0]);
  assert.equal(g.cond.inputs.strength, DEPTH.strength);
  assert.ok(g.cond.inputs.end_percent < g.cn.inputs.end_percent, 'depth lets go before lineart');
});

test('without a depth image, or with --depth-strength 0, the graph is lineart only', () => {
  for (const g of [
    draftGraph({ cfg, style, world, sketchName: 's', guideName: 'g', seed: 1 }),
    draftGraph({
      cfg,
      style,
      world,
      sketchName: 's',
      guideName: 'g',
      depthName: 'd',
      seed: 1,
      opts: { depthStrength: 0 },
    }),
    refineGraph({
      cfg,
      style,
      world,
      draftName: 'x',
      guideName: 'g',
      seed: 1,
      opts: { depthStrength: 0 },
      depthName: 'd',
    }),
  ]) {
    assert.equal(g.cond, undefined);
    assert.deepEqual(g.sample.inputs.positive, ['cn', 0]);
  }
});

test('refine uses a weaker, shorter depth pass', () => {
  const g = refineGraph({
    cfg,
    style,
    world,
    draftName: 'x',
    guideName: 'g',
    depthName: 'd',
    seed: 1,
  });
  assert.equal(g.cond.inputs.strength, DEPTH.refineStrength);
  assert.equal(g.cond.inputs.end_percent, DEPTH.refineEnd);
});
