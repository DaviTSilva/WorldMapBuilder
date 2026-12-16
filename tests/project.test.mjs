import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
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

test('importStory replaces the story and reports its length', async () => {
  const p = Project.create(`import-${Date.now()}`);
  const src = resolve(tmpdir(), `wmb-story-${Date.now()}.txt`);
  writeFileSync(src, 'A small kingdom by the sea.');
  assert.equal(await p.importStory(src), 27);
  assert.match(p.storyFile(), /story\.md$/);
});

test('a story can span several files and folders, and grow later', async () => {
  const dir = resolve(tmpdir(), `wmb-sources-${Date.now()}`);
  mkdirSync(resolve(dir, 'chapters'), { recursive: true });
  writeFileSync(resolve(dir, 'bible.md'), 'The world bible.');
  writeFileSync(resolve(dir, 'chapters', '01.txt'), 'Chapter one.');
  writeFileSync(resolve(dir, 'chapters', 'notes.rtf'), 'ignored: not a story format');
  const p = Project.create(`multi-${Date.now()}`);
  await p.importStory([resolve(dir, 'bible.md'), resolve(dir, 'chapters')]);
  assert.deepEqual(
    p.sources().map(s => s.name),
    ['bible', '01'],
  );
  const story = readFileSync(p.file('story.md'), 'utf8');
  assert.match(
    story,
    /\[Source file: bible\][\s\S]*The world bible[\s\S]*\[Source file: 01\][\s\S]*Chapter one/,
  );

  writeFileSync(resolve(dir, 'map-notes.md'), 'Rivers run east.');
  await p.importStory(resolve(dir, 'map-notes.md'), { append: true });
  assert.equal(p.sources().length, 3);
  await p.importStory(resolve(dir, 'bible.md'));
  assert.equal(p.sources().length, 1, 'a new import without append replaces the sources');
});
