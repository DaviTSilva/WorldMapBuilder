// Shared test setup: every test file works in its own temporary projects folder.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

process.env.WMB_PROJECTS ??= mkdtempSync(resolve(tmpdir(), 'wmb-test-'));

export const EXAMPLE_DIR = resolve(import.meta.dirname, '..', 'examples', 'vesper');
export const exampleWorld = () =>
  JSON.parse(readFileSync(resolve(EXAMPLE_DIR, 'world.json'), 'utf8'));

/** A small terrain plan used by the terrain tests. */
export const PLAN = {
  masses: [
    {
      id: 'north',
      spine: [
        [20, 15],
        [50, 12],
        [80, 16],
      ],
      width: [14, 18, 12],
      rough: 0.5,
    },
    { id: 'isle', spine: [[12, 40]], width: 8 },
  ],
  ranges: [
    {
      name: 'Spine',
      spine: [
        [40, 10],
        [60, 12],
      ],
      height: 0.9,
    },
  ],
  rivers: [{ name: 'Long', source: [55, 14] }],
  features: [
    { type: 'delta', river: 'Long', channels: 5 },
    { type: 'reef_belt', around: 'isle', distance: 2 },
    { type: 'bay', at: [50, 20], size: 3 },
  ],
  climate: { latTop: 60, latBottom: 10 },
};
