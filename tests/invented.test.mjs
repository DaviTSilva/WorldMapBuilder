import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { storyNameTest, checkInvented } from '../src/analysis/invented.mjs';
import { composeMap } from '../src/render/compose.mjs';

const story = readFileSync(
  new URL('../examples/ember-reach-terrain/story.md', import.meta.url),
  'utf8',
);

test("a name is the story's when the story has it, its article aside, or most of its words", () => {
  const inStory = storyNameTest(story);
  for (const name of [
    'Harrowmere',
    'The Ashen Steppe',
    "Corrin's Rock Lighthouse",
    'Cinder Gate',
    'Pale Ocean',
  ])
    assert.ok(inStory(name), name);
  for (const name of ['Dustwell', 'Lake Sere', 'Ashwind Kurgans', 'Seren Camp', 'Old Dun Cairns'])
    assert.ok(!inStory(name), name);
  // the digest's names count, in any case
  assert.ok(storyNameTest('nothing here', { places: [{ name: 'Lake Sere' }] })('lake sere'));
});

const world = () => ({
  meta: { title: 'The Ember Reach', aspect: '3:2', language: 'en' },
  land: [
    {
      name: 'The Reach',
      polygon: [
        [5, 5],
        [95, 5],
        [95, 60],
        [5, 60],
      ],
    },
  ],
  cities: [
    { name: 'Harrowmere', x: 80, y: 30, capital: true },
    { name: 'Dustwell', x: 40, y: 30 },
  ],
  landmarks: [{ name: 'Ashwind Kurgans', x: 30, y: 40, kind: 'monument' }],
  rivers: [
    {
      name: 'Mirrow',
      path: [
        [50, 20],
        [50, 59],
      ],
    },
  ],
});

test('by default a name the story does not give is an error the repair round acts on', () => {
  const errors = checkInvented(world(), story);
  assert.equal(errors.length, 3);
  assert.match(
    errors.find(e => e.includes('Dustwell')),
    /city "Dustwell" is not named in the story.*remove it/,
  );
  // a river may stay, unnamed
  assert.match(
    errors.find(e => e.includes('Mirrow')),
    /leave it unnamed/,
  );
});

test('co-creation keeps invented places, marks them, and the map draws them with an asterisk', () => {
  const w = world();
  assert.deepEqual(checkInvented(w, story, { creativity: 'cocreate' }), []);
  assert.equal(w.cities[1].proposal, true);
  assert.equal(w.landmarks[0].proposal, true);
  assert.equal(w.cities[0].proposal, undefined);
  const { svg } = composeMap(w, { artHref: null, symbols: false });
  assert.match(svg, />Dustwell\*</);
  assert.doesNotMatch(svg, />Harrowmere\*</);
  assert.match(svg, /Proposed, not in the story/);
  // a story-only map has no such legend row
  const plain = world();
  plain.cities.pop();
  plain.landmarks = [];
  assert.doesNotMatch(
    composeMap(plain, { artHref: null, symbols: false }).svg,
    /Proposed, not in the story/,
  );
});
