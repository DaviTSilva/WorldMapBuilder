// Golden-output test: geometry, sketch, relief and label layout are deterministic for a given world.json,
import './helpers.mjs';
// so any refactor that changes their output by a single byte is caught here.
// After an intentional visual change, refresh the digests with:  UPDATE_SNAPSHOTS=1 npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderExample, sha256 } from './snapshot.mjs';

const FILE = new URL('./snapshots.json', import.meta.url);

test('example world renders byte-identical sketch, guide, relief and overlay', () => {
  const outputs = renderExample();
  const actual = Object.fromEntries(
    Object.entries(outputs).map(([name, data]) => [name, sha256(data)]),
  );
  if (process.env.UPDATE_SNAPSHOTS || !existsSync(FILE)) {
    writeFileSync(FILE, JSON.stringify(actual, null, 2) + '\n');
    return;
  }
  const expected = JSON.parse(readFileSync(FILE, 'utf8'));
  const changed = Object.keys(expected).filter(name => expected[name] !== actual[name]);
  if (changed.length) {
    const dir = join(tmpdir(), 'wmb-snapshot-diff');
    mkdirSync(dir, { recursive: true });
    for (const name of changed) writeFileSync(join(dir, name), outputs[name]);
    assert.fail(`Output changed: ${changed.join(', ')}. Actual files written to ${dir}`);
  }
});
