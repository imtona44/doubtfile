import assert from 'node:assert/strict';
import test from 'node:test';
import { checkJpeg } from '../extension/engine/jpeg.js';
import { bytes, jpeg, mp4, zip } from './samples.js';

const run = (...parts) => {
  const found = [];
  checkJpeg(bytes(...parts), (id, level) => found.push(`${id}:${level}`));
  return found;
};

test('ordinary pictures', () => {
  assert.deepEqual(run(jpeg()), []);
  assert.deepEqual(run(jpeg({ exif: jpeg(), comment: 'Made with a camera' })), []); // embedded thumbnail
});

test('extra data that phones add', () => {
  assert.deepEqual(run(jpeg(), jpeg()), ['extra-picture:note']);
  assert.deepEqual(run(jpeg(), mp4()), ['extra-video:note']);
  assert.deepEqual(run(jpeg(), jpeg(), mp4()), ['extra-picture:note', 'extra-video:note']);
  assert.deepEqual(run(jpeg(), '\0\0\0\0'), ['extra-padding:note']);
});

test('archives after the picture', () => {
  assert.deepEqual(run(jpeg(), zip()), ['hidden-archive:suspicious']);
  assert.deepEqual(run(jpeg(), jpeg(), zip()), ['extra-picture:note', 'hidden-archive:suspicious']);
  assert.deepEqual(run(jpeg(), mp4(), zip()), ['hidden-archive:suspicious']);
  assert.deepEqual(run(jpeg(), 'Rar!\x1a\x07\x01\0'), ['hidden-archive:suspicious']);
  assert.deepEqual(run(jpeg(), '7z\xbc\xaf\x27\x1c'), ['hidden-archive:suspicious']);
  assert.deepEqual(run(jpeg(), 'PK\x03\x04 by chance, without a valid header'), ['extra-unknown:unchecked']);
});

test('scripts after the picture or in metadata', () => {
  assert.deepEqual(run(jpeg(), '<?php echo 1;'), ['hidden-script:suspicious']);
  assert.deepEqual(run(jpeg({ comment: '<SCRIPT>' })), ['hidden-script:suspicious']);
  assert.deepEqual(run(jpeg({ exif: '<?php' })), ['hidden-script:suspicious']);
  assert.deepEqual(run(jpeg(), '<HTA:APPLICATION id=a>'), ['hidden-hta:dangerous']);
  assert.deepEqual(run(jpeg({ pixels: '<script' })), []);
});

test('Linux and Mac programs after the picture', () => {
  assert.deepEqual(run(jpeg(), '\x7fELF\x02'), ['hidden-program:dangerous']);
  assert.deepEqual(run(jpeg(), '\0\0\xcf\xfa\xed\xfe'), ['hidden-program:dangerous']);
});

test('anything else is reported as not checked', () => {
  assert.deepEqual(run(jpeg(), 'something'), ['extra-unknown:unchecked']);
  assert.deepEqual(run(jpeg().subarray(0, -2)), ['damaged:unchecked']);
  assert.deepEqual(run([0xff, 0xd8, 0xff]), ['damaged:unchecked']);
});
