// Shared test setup: every test file works in its own temporary projects folder.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

process.env.WMB_PROJECTS ??= mkdtempSync(resolve(tmpdir(), 'wmb-test-'));

export const EXAMPLE_DIR = resolve(import.meta.dirname, '..', 'examples', 'vesper');
export const exampleWorld = () =>
  JSON.parse(readFileSync(resolve(EXAMPLE_DIR, 'world.json'), 'utf8'));
