import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { makePdf } from './helpers.mjs';
import { createStudioServer } from '../src/studio/server.mjs';

let server, base;
before(async () => {
  server = createStudioServer();
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('a story upload creates a project with normalised text', async () => {
  const res = await fetch(`${base}/api/new`, {
    method: 'POST',
    headers: { 'x-name': 'Upload Test', 'x-filename': 'tale.md' },
    body: '# A tale\n\nOnce upon a time.',
  });
  assert.equal(res.status, 200);
  const info = await res.json();
  assert.equal(info.name, 'upload-test');
  const story = await (await fetch(`${base}/files/upload-test/story.md`)).text();
  assert.match(story, /Once upon a time/);
});

test('Studio turns an uploaded PDF into story text', async () => {
  const pdf = makePdf([
    [
      [50, 520, 16, 'Chapter I'],
      [50, 480, 11, 'The ferry left at dawn.'],
    ],
  ]);
  const res = await fetch(`${base}/api/new`, {
    method: 'POST',
    headers: { 'x-name': 'pdf-upload', 'x-filename': 'novel.pdf' },
    body: pdf,
  });
  assert.equal(res.status, 200);
  const story = await (await fetch(`${base}/files/pdf-upload/story.md`)).text();
  assert.match(story, /# Chapter I\n\nThe ferry left at dawn\./);
});

test('more documents can be appended to a project from Studio', async () => {
  const res = await fetch(`${base}/api/new`, {
    method: 'POST',
    headers: { 'x-name': 'upload-test', 'x-filename': '../../evil name?.md', 'x-append': '1' },
    body: 'Second document.',
  });
  const info = await res.json();
  assert.deepEqual(
    info.sources.map(s => s.name),
    ['tale', 'evil name_'],
  );
  const story = await (await fetch(`${base}/files/upload-test/story.md`)).text();
  assert.match(story, /Once upon a time[\s\S]*Second document/);
});

test('file serving cannot escape the project folder', async () => {
  for (const path of [
    '/files/upload-test/..%2F..%2Fpackage.json',
    '/files/upload-test/../../package.json',
  ])
    assert.equal((await fetch(base + path)).status, 404, path);
});

test('unknown projects and steps are rejected', async () => {
  const res = await fetch(`${base}/api/run`, {
    method: 'POST',
    body: JSON.stringify({ project: 'does-not-exist', step: 'sketch' }),
  });
  assert.equal(res.status, 404);
});
