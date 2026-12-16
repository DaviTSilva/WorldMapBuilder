import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  paragraphs,
  gazetteer,
  keptWhole,
  geoExcerpt,
  excerptBudget,
  EXCERPT,
} from '../src/analysis/extract.mjs';
import { analyze } from '../src/analysis/analyze.mjs';
import { Project } from '../src/core/project.mjs';
import { startMock } from './mock-llm.mjs';
import './helpers.mjs';

// a long synthetic novel: dialogue filler with, now and then, a passage that says where a place is
const PLACES = ['Greywater', 'Mount Orrin', 'Saltmarsh', 'the Iron Bay', 'Kell Pass'];
const filler = k =>
  `"I don't know," said Tomas, and Mara laughed at him for the ${k}th time. They ate bread and argued about the weather until night.`;
const novel = (chapters = 60, per = 40) => {
  const out = [];
  for (let c = 1; c <= chapters; c++) {
    out.push(`Chapter ${c}`);
    for (let k = 0; k < per; k++) {
      if (k === 7) {
        const p = PLACES[c % PLACES.length];
        out.push(
          `They rode north for three days from ${p} along the river road, until the mountains of ${PLACES[(c + 1) % PLACES.length]} rose to the east beyond the forest.`,
        );
      } else out.push(filler(k));
    }
  }
  return out.join('\n\n');
};

test('paragraphs: hard-wrapped text (as from a PDF) is cut at sentence ends, chapters remembered', () => {
  const wrapped = Array.from(
    { length: 400 },
    (_, i) => `word ${i} goes here and the line ends.`,
  ).join('\n');
  const ps = paragraphs(`Chapter 1\n${wrapped}\nChapter 2\n${wrapped}`);
  assert.ok(ps.length > 10, `${ps.length} blocks`);
  assert.ok(ps.every(p => p.text.length < 2200));
  assert.equal(ps[0].chapter, 'Chapter 1');
  assert.equal(ps.at(-1).chapter, 'Chapter 2');
});

test('gazetteer: place-like names, not contractions or possessives', () => {
  const g = gazetteer(
    `I'll go. They sailed to Skeleton Island and then to Skeleton Island again. Silver's leg hurt; Silver said no. ` +
      `North of Bristol the road ran on. At Bristol we met. Mara laughed. Mara wept.`,
  );
  const names = g.map(e => e.name);
  assert.ok(names.includes('Skeleton Island') && names.includes('Bristol'));
  assert.ok(!names.some(n => /'|’/.test(n)), 'no contractions or possessives');
  assert.ok(g.find(e => e.name === 'Bristol').placeLike);
  assert.ok(!g.find(e => e.name === 'Mara')?.placeLike, 'a person is not place-like');
});

test('short and world-describing documents are kept whole; a novel is not', () => {
  assert.ok(keptWhole({ name: 'notes', text: 'x'.repeat(1000) }));
  assert.ok(keptWhole({ name: 'Atlas of the realm', text: 'a '.repeat(30_000) }));
  const geography = 'The river runs south from the mountains to the sea past the forest. '.repeat(
    800,
  );
  assert.ok(keptWhole({ name: 'chapter-notes', text: geography }), 'dense in geography words');
  assert.ok(!keptWhole({ name: 'book one', text: novel(20) }));
});

test('a long story is cut to its budget and keeps every place and the whole bible', () => {
  const bible = {
    name: 'World bible',
    text: 'Greywater lies on the Iron Bay, south of Kell Pass.',
  };
  const book = { name: 'Book one', text: novel() };
  const r = geoExcerpt([bible, book], { budget: 20_000 });
  assert.ok(r.text.length <= 20_500, `${r.text.length}`);
  assert.ok(r.text.includes(bible.text), 'the bible is kept whole');
  for (const p of ['Greywater', 'Mount Orrin', 'Saltmarsh', 'Kell Pass'])
    assert.ok(r.text.includes(p), p);
  assert.ok(r.text.includes('### Chapter'), 'chapter marks');
  assert.ok(!r.text.includes('argued about the weather') || r.stats.kept < r.stats.paragraphs / 2);
  assert.equal(r.stats.covered, r.stats.places);
});

test('the excerpt budget grows with the work, within limits', () => {
  assert.equal(excerptBudget(200_000), EXCERPT.budget);
  assert.equal(excerptBudget(5_000_000), 150_000);
  assert.equal(excerptBudget(20_000_000), EXCERPT.maxBudget);
});

test('a saga of millions of characters is excerpted in seconds', () => {
  const big = novel(1500, 40); // ~3.4 million characters
  const t0 = Date.now();
  const r = geoExcerpt([{ name: 'saga', text: big }]);
  assert.ok(big.length > 3_000_000);
  assert.ok(Date.now() - t0 < 15_000, `${Date.now() - t0} ms`);
  assert.ok(r.text.length <= excerptBudget(big.length) + 500);
});

test('analyze reads a long story through its excerpt and lists the names found (mock LLM)', async () => {
  const mock = await startMock();
  try {
    const project = Project.create('t-long-story');
    project.update({ aspect: '16:9' });
    const file = resolve(process.env.WMB_PROJECTS, 'long-novel.md');
    writeFileSync(file, novel(80, 40));
    await project.importStory(file);
    project.cfg.llm = { provider: 'openai', baseUrl: mock.url, model: 'mock' };
    process.env.OPENAI_API_KEY = 'test';
    await analyze(project, { say: () => {} });
    const digestPrompt = mock.prompts[mock.calls.indexOf('digest')];
    assert.ok(digestPrompt.length < project.story().length, 'the excerpt, not the whole story');
    assert.match(digestPrompt, /geographic excerpt of a longer text/);
    assert.match(digestPrompt, /Greywater \(\d+\)/);
    assert.ok(project.file('00-excerpt.md'));
  } finally {
    mock.close();
  }
});
