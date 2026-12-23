import assert from 'node:assert/strict';
import test from 'node:test';
import { checkName } from '../extension/engine/name.js';

const run = (name) => {
  const found = [];
  checkName(name, (id, level) => found.push(`${id}:${level}`));
  return found;
};

test('double extension', () => {
  assert.deepEqual(run('invoice.pdf.exe'), ['name-double:dangerous']);
  assert.deepEqual(run('Invoice.PDF (1).EXE'), ['name-double:dangerous']);
  assert.deepEqual(run('photo.jpg.scr. '), ['name-double:dangerous']);
});

test('spaces that push the real extension out of view', () => {
  assert.deepEqual(run('invoice.pdf          .exe'), ['name-spaces:dangerous', 'name-double:dangerous']);
  assert.deepEqual(run('invoice      .exe'), ['name-spaces:dangerous']);
});

test('characters that reverse the text', () => {
  assert.deepEqual(run('photo\u202egpj.exe'), ['name-direction:dangerous']);
  assert.deepEqual(run('photo\u202e.jpg'), ['name-direction-harmless:note']);
});

test('ordinary names', () => {
  for (const name of ['setup.exe', 'pdf.js', 'report.final.pdf', 'archive.tar.gz', 'my   photo.jpg', 'صورة.jpg', 'README', '']) {
    assert.deepEqual(run(name), [], name);
  }
});
