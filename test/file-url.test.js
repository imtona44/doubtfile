import assert from 'node:assert/strict';
import test from 'node:test';
import { fileName, fileUrl } from '../extension/file-url.js';

test('file addresses', () => {
  assert.equal(fileUrl('C:\\Users\\Me\\a b #1 100%.jpg'), 'file:///C:/Users/Me/a%20b%20%231%20100%25.jpg');
  assert.equal(fileUrl('\\\\server\\share\\a.pdf'), 'file://server/share/a.pdf');
  assert.equal(fileUrl('/home/me/back\\slash?.pdf'), 'file:///home/me/back%5Cslash%3F.pdf');
});

test('file names', () => {
  assert.equal(fileName('C:\\Users\\Me\\invoice.pdf.exe'), 'invoice.pdf.exe');
  assert.equal(fileName('/home/me/a.pdf'), 'a.pdf');
});
