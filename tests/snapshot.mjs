// Renders the deterministic, text-based outputs of the pipeline for the bundled example world.
// Only their SHA-256 digests are committed (tests/snapshots.json); see tests/snapshot.test.mjs.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { sketchSvg, guideSvg } from '../src/render/sketch.mjs';
import { composeSvg } from '../src/render/compose.mjs';
import { heightField } from '../src/render/relief.mjs';

export const sha256 = data => createHash('sha256').update(data).digest('hex');

export function renderExample() {
  const world = JSON.parse(readFileSync(new URL('../examples/vesper/world.json', import.meta.url)));
  return {
    'sketch.svg': sketchSvg(world),
    'guide.svg': guideSvg(world),
    'overlay.svg': composeSvg(world, { artHref: null }),
    'heightfield.f32': Buffer.from(heightField(world).H.buffer),
  };
}
