import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { exampleWorld } from './helpers.mjs';
import { Project, slug, worldJson } from '../src/core/project.mjs';

test('worldJson round-trips and keeps coordinates on one line', () => {
  const world = exampleWorld();
  const text = worldJson(world);
  assert.deepEqual(JSON.parse(text), world);
  assert.match(text, /"polygon": \[\[[-\d.]+, [-\d.]+\], \[/);
});

test('slug makes safe project names', () => {
  assert.equal(slug('O Império de Vésper!'), 'o-imperio-de-vesper');
});

test('importStory replaces the story and reports its length', () => {
  const p = Project.create(`import-${Date.now()}`);
  const src = resolve(tmpdir(), `wmb-story-${Date.now()}.txt`);
  writeFileSync(src, 'A small kingdom by the sea.');
  assert.equal(p.importStory(src), 27);
  assert.match(p.storyFile(), /story\.md$/);
});
