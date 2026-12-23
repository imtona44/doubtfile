import assert from 'node:assert/strict';
import test from 'node:test';
import { findWindowsProgram } from '../extension/engine/programs.js';
import { identify } from '../extension/engine/type.js';
import { bytes, jpeg, mp4, pdf, program, zip } from './samples.js';

test('identifies content', () => {
  const cases = {
    windows: program(),
    linux: '\x7fELF\x02',
    mac: '\xcf\xfa\xed\xfe',
    shortcut: 'L\0\0\0\x01\x14\x02\0',
    jpeg: jpeg(),
    png: '\x89PNG\r\n\x1a\n',
    webp: 'RIFF\0\0\0\0WEBP',
    heif: '\0\0\0\x18ftypheic',
    mp4: mp4(),
    zip: zip(),
    ole: '\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1',
    html: '\n<!DOCTYPE html><p>',
    pdf: pdf(),
    unknown: 'hello',
  };
  for (const [type, sample] of Object.entries(cases)) assert.equal(identify(bytes(sample)), type);
});

test('finds a PDF header that is not at the very start', () => {
  assert.equal(identify(bytes('junk\n', pdf())), 'pdf');
});

test('finds a program at any position', () => {
  assert.equal(findWindowsProgram(bytes('MZ junk ', program())), 8);
});

test('ignores MZ that does not lead to a program header', () => {
  assert.equal(findWindowsProgram(bytes('MZ', 'x'.repeat(300), 'MZ')), -1);
  const unknownMachine = program();
  unknownMachine.writeUInt16LE(0x1234, 132);
  assert.equal(findWindowsProgram(bytes(unknownMachine)), -1);
});
