import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { readPdf, pageLines, paragraphs, dropFurniture } from '../src/core/pdf.mjs';
import { readStory } from '../src/core/story.mjs';
import { makePdf } from './helpers.mjs';

// A four-page book: a running head and a page number on every page, a chapter heading, a word split by
// a hyphen across lines, an indented paragraph, a dialogue line and a paragraph that runs onto the next page.
function book() {
  const page = (n, body) => [[60, 570, 9, 'THE GREY HAVEN'], ...body, [200, 30, 9, String(n)]];
  const L = (y, t, x = 50) => [x, y, 11, t];
  return [
    page(1, [
      [50, 520, 16, 'Chapter I'],
      [50, 500, 14, 'The Quiet Harbour'],
      L(470, 'The harbour lay below the old lighthouse, where the'),
      L(456, 'fishing boats came home each evening, and the mer-'),
      L(442, 'chants waited on the quay for news of the islands.'),
      L(428, 'Nobody remembered the storm.', 64),
    ]),
    page(2, [
      L(540, '- Where is the ferry? asked the girl.'),
      L(526, 'The road climbed north through the marsh towards the'),
    ]),
    page(3, [
      L(540, 'ruined abbey and the river crossing beyond it.'),
      [50, 500, 11, 'Chapter II'],
    ]),
    page(4, [L(540, 'The abbey bell rang at dusk over the hills.')]),
  ];
}

test('readPdf rebuilds paragraphs and chapters, and drops running heads and page numbers', async () => {
  const text = await readPdf(makePdf(book()));
  const parts = text.trim().split('\n\n');
  assert.equal(parts[0], '# Chapter I — The Quiet Harbour');
  assert.match(parts[1], /evening, and the merchants waited on the quay/);
  assert.equal(parts[2], 'Nobody remembered the storm.');
  assert.equal(parts[3], '- Where is the ferry? asked the girl.');
  assert.equal(
    parts[4],
    'The road climbed north through the marsh towards the ruined abbey and the river crossing beyond it.',
  );
  assert.equal(parts[5], '# Chapter II');
  assert.doesNotMatch(text, /GREY HAVEN/);
  assert.doesNotMatch(text, /^\d+$/m);
});

test('readStory reads a .pdf file', async () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'wmb-pdf-'));
  const file = resolve(dir, 'book.pdf');
  writeFileSync(file, makePdf(book()));
  assert.match(await readStory(file), /^# Chapter I/);
});

test('readPdf explains a PDF without a text layer and a file that is not a PDF', async () => {
  await assert.rejects(readPdf(makePdf([[], [], []])), /no text layer/);
  await assert.rejects(readPdf(Buffer.from('not a pdf at all')), /Could not read the PDF/);
});

test('pageLines joins glyph runs on one baseline, with a space only where there is a gap', () => {
  const run = (str, x, y, w) => ({ str, transform: [11, 0, 0, 11, x, y], width: w });
  const lines = pageLines([
    run('Hel', 50, 500, 18),
    run('lo', 68, 500, 10),
    run('world', 85, 500.4, 28),
    run('Next', 50, 486, 22),
  ]);
  assert.deepEqual(
    lines.map(l => l.text),
    ['Hello world', 'Next'],
  );
});

test('a hyphen before a Portuguese clitic is kept when the line breaks there', () => {
  const l = (y, text) => ({ text, x: 50, right: 300, y, size: 11 });
  const text = paragraphs([
    [l(500, 'e então disse-'), l(486, 'lhe que fosse em-'), l(472, 'bora daqui.')],
  ]);
  assert.equal(text.trim(), 'e então disse-lhe que fosse embora daqui.');
});

test('dropFurniture keeps a line that only looks like a page number in the middle of a page', () => {
  const l = (y, text) => ({ text, x: 50, right: 300, y, size: 11 });
  const pages = ['one', 'two', 'three', 'four'].map((w, n) => [
    l(560, 'Head'),
    l(540, `first line of page ${w}`),
    l(520, '1914'),
    l(500, `last line of page ${w}`),
    l(30, String(n + 1)),
  ]);
  assert.deepEqual(
    dropFurniture(pages)[0].map(x => x.text),
    ['first line of page one', '1914', 'last line of page one'],
  );
});
