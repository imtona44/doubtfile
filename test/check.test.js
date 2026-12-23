import assert from 'node:assert/strict';
import test from 'node:test';
import { check } from '../extension/engine/check.js';
import { bytes, jpeg, pdf, program, zip } from './samples.js';

const run = async (name, ...parts) => {
  const { result, findings } = await check({ name, bytes: bytes(...parts) });
  return [result, ...findings.map((f) => f.id)];
};

test('nothing found', async () => {
  assert.deepEqual(await run('a.jpg', jpeg()), ['nothing']);
  assert.deepEqual(await run('a.pdf', pdf()), ['nothing']);
  assert.deepEqual(await run('a.jpg', jpeg({ pixels: 'MZ by chance' })), ['nothing']);
});

test('programs', async () => {
  assert.deepEqual(await run('a.jpg', program()), ['dangerous', 'disguised-program']);
  assert.deepEqual(await run('a.docx', 'L\0\0\0\x01\x14\x02\0'), ['dangerous', 'disguised-program']);
  assert.deepEqual(await run('setup.exe', program()), ['unchecked', 'open-program']);
  assert.deepEqual(await run('invoice.pdf.exe', program()), ['dangerous', 'name-double']);
});

test('programs hidden in real files, with their position', async () => {
  const picture = jpeg();
  const { result, findings } = await check({ name: 'a.jpg', bytes: bytes(picture, program()) });
  assert.equal(result, 'dangerous');
  assert.deepEqual(findings, [{ id: 'hidden-program', level: 'dangerous', offset: picture.length }]);
  assert.deepEqual(await run('a.jpg', jpeg({ comment: program() })), ['dangerous', 'hidden-program']);
  assert.deepEqual(await run('a.pdf', pdf(), program()), ['dangerous', 'hidden-program']);
});

test('content that does not match the extension', async () => {
  assert.deepEqual(await run('a.jpg', zip()), ['suspicious', 'wrong-type']);
  assert.deepEqual(await run('a.pdf', '<html>'), ['suspicious', 'wrong-type']);
  assert.deepEqual(await run('a.pdf', '\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'), ['suspicious', 'wrong-type']);
  assert.deepEqual(await run('a.jpg', pdf()), ['suspicious', 'wrong-type']);
  assert.deepEqual(await run('a.pdf', jpeg()), ['suspicious', 'wrong-type']);
  assert.deepEqual(await run('a.jpg', 'RIFF\0\0\0\0WEBP'), ['unchecked', 'other-image']);
  assert.deepEqual(await run('a.jpg', 'hello'), ['unchecked', 'unrecognized']);
  assert.deepEqual(await run('a.png', jpeg()), ['nothing', 'different-type']);
});

test('the content decides which checks run', async () => {
  assert.deepEqual(await run('a.jpg', pdf('9 0 obj\n<< /S /Launch >>\nendobj\n')), ['suspicious', 'wrong-type', 'pdf-launch']);
});

test('other and empty files', async () => {
  assert.deepEqual(await run('a.txt', 'hello'), ['unchecked', 'basic-only']);
  assert.deepEqual(await run('a.jpg', ''), ['unchecked', 'empty']);
});

test('reports each finding once and as it is found', async () => {
  const seen = [];
  const { findings } = await check({ name: 'a.jpg', bytes: bytes(jpeg({ comment: '<?php' }), '<?php') }, (f) => seen.push(f));
  assert.deepEqual(seen, findings);
  assert.equal(findings.length, 1);
});

test('fingerprint', async () => {
  const { sha256 } = await check({ name: 'a.txt', bytes: bytes('abc') });
  assert.equal(sha256, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
