import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPdf } from '../extension/engine/pdf.js';
import { pdfHeader } from '../extension/engine/type.js';
import { bytes, jpeg, pdf, program, stream, zip } from './samples.js';

const run = async (...parts) => {
  const found = [];
  const file = bytes(...parts);
  await checkPdf(file, pdfHeader(file), (id, level) => found.push(`${id}:${level}`));
  return found;
};
const object = (text) => `9 0 obj\n<< ${text} >>\nendobj\n`;

test('ordinary PDFs', async () => {
  assert.deepEqual(await run(pdf()), []);
  assert.deepEqual(await run(pdf(object('/AcroForm 3 0 R /OpenAction [3 0 R /Fit] /URI (https://example.com)'))), []);
  assert.deepEqual(await run(pdf(), object('/Type /Page'), 'startxref\n0\n%%EOF\r\n'), []); // edited and saved again
  assert.deepEqual(await run(pdf(stream(5, '/Subtype /Image', 'x /JS /Launch /AA x', { compress: false }))), []);
  assert.deepEqual(await run(pdf(stream(5, '/Type /ObjStm', '<< /Type /Page >>'))), []);
});

test('links that open ordinary files', async () => {
  const link = (name) => object(`/S /Launch /F ${name}`);
  assert.deepEqual(await run(pdf(link('(Sector16.asm)'))), ['pdf-file-link:note']);
  assert.deepEqual(await run(pdf(link('(notes.docx)'), object('/OpenAction [3 0 R /Fit]'))), ['pdf-file-link:note']);
  assert.deepEqual(await run(pdf(link('<FEFF0061002E007000640066>'))), ['pdf-file-link:note']);
  assert.deepEqual(await run(pdf(link('(a.pdf)'), object('/URI (https://example.com)'), object('/Title (Using setup.exe)'))), ['pdf-file-link:note']);
});

test('actions that open programs', async () => {
  const auto = object('/OpenAction 9 0 R');
  assert.deepEqual(await run(pdf(object('/S /Launch /F (setup.exe)'))), ['pdf-launch:suspicious']);
  assert.deepEqual(await run(pdf(auto, object('/S /Launch /F (setup.exe)'))), ['pdf-launch-auto:dangerous']);
  assert.deepEqual(await run(pdf(auto, object('/S /Launch /F (report \\(1\\).e\\170e)'))), ['pdf-launch-auto:dangerous']);
  assert.deepEqual(await run(pdf(auto, object('/S /Launch /F (report (1).exe)'))), ['pdf-launch-auto:dangerous']);
  assert.deepEqual(await run(pdf(auto, object('/S /Launch /Win << /F (a.pdf) /P (x) >>'))), ['pdf-launch-auto:dangerous']);
  // The real target is stored elsewhere, next to a harmless decoy.
  assert.deepEqual(await run(pdf(auto, object('/S /Launch /F 7 0 R'), '7 0 obj\n(C:\\\\Windows\\\\cmd)\nendobj\n', object('/F (a.pdf)'))), ['pdf-launch-auto:dangerous']);
  assert.deepEqual(await run(pdf(object('/S /Launch'))), ['pdf-launch:suspicious']);
  assert.deepEqual(await run(pdf(object('/S /Launch /F (\\\\\\\\server\\\\a.pdf)'))), ['pdf-launch:suspicious']);
  assert.deepEqual(await run(pdf(stream(5, '/Type /ObjStm', '<< /OpenAction << /S /Launch /F (a.exe) >> >>'))), ['pdf-launch-auto:dangerous']);
});

test('scripts', async () => {
  const js = (code) => object(`/S /JavaScript /JS (${code})`);
  const form = object('/AA << /K 3 0 R >> /OpenAction 4 0 R');
  assert.deepEqual(await run(pdf(form, js('AFNumber_Format\\(2, 0\\);'))), ['pdf-script:note']);
  assert.deepEqual(await run(pdf(js('var s = String.fromCharCode\\(65\\);'))), ['pdf-script:note']);
  assert.deepEqual(await run(pdf(js('eval\\(unescape\\(x\\)\\);'))), ['pdf-script-risky:suspicious']);
  assert.deepEqual(await run(pdf(object('/S /JavaScript /JS 5 0 R'), stream(5, '', 'eval(unescape(x));'))), ['pdf-script-risky:suspicious']);
  assert.deepEqual(await run(pdf(object('/S /JavaScript /JS 77 0 R'))), ['pdf-script:note', 'pdf-unreadable:unchecked']);
  assert.deepEqual(await run(pdf(object('/Subtype /RichMedia'))), ['pdf-media:note']);
});

test('disguised names', async () => {
  assert.deepEqual(await run(pdf(object('/S /J#61vaScript'))), ['pdf-disguised-name:suspicious', 'pdf-script:note']);
  assert.deepEqual(await run(pdf(object('/My#20Name /Type'))), []);
});

test('scripts that open an attachment', async () => {
  const opens = object('/S /JavaScript /JS (this.exportDataObject\\({ nLaunch: 2 }\\);)');
  const attached = (data) => stream(5, '/Type /EmbeddedFile', data);
  assert.deepEqual(await run(pdf(opens)), ['pdf-script:note']);
  assert.deepEqual(await run(pdf(opens, attached(jpeg()))), ['pdf-attachment:note', 'pdf-script:note']);
  assert.deepEqual(await run(pdf(opens, attached(pdf()))), ['pdf-attachment:note', 'pdf-script:note']);
  assert.deepEqual(await run(pdf(opens, attached(zip()))), ['pdf-attachment:note', 'pdf-script-risky:suspicious']);
  assert.deepEqual(await run(pdf(opens, attached('unknown'))), ['pdf-attachment:note', 'pdf-script-risky:suspicious']);
  assert.deepEqual(await run(pdf(opens, object('/EF << /F 77 0 R >>'))), ['pdf-script-risky:suspicious']);
  assert.deepEqual(await run(pdf(opens, stream(5, '/Type /ObjStm /Filter /Other', 'x', { compress: false }))), ['pdf-script-risky:suspicious', 'pdf-unreadable:unchecked']);
});

test('attached PDFs are checked too', async () => {
  const plain = pdf(stream(6, '/Type /Metadata', 'x', { compress: false }));
  assert.deepEqual(await run(pdf(stream(5, '/Type /EmbeddedFile', plain, { compress: false }))), ['pdf-attachment:note']);
  const inner = pdf(object('/S /JavaScript /JS (eval\\(unescape\\(x\\)\\);)'));
  const middle = pdf(stream(5, '/Type /EmbeddedFile', inner));
  assert.ok((await run(pdf(stream(5, '/Type /EmbeddedFile', middle)))).includes('pdf-script-risky:suspicious'));
});

test('attachments', async () => {
  const link = (name) => object(`/Type /Filespec /F ${name} /EF << /F 5 0 R >>`);
  assert.deepEqual(await run(pdf(stream(5, '/Type /EmbeddedFile', 'notes'), link('(notes.txt)'))), ['pdf-attachment:note']);
  assert.deepEqual(await run(pdf(stream(5, '/Type /EmbeddedFile', program()), link('(notes.txt)'))), ['pdf-attached-program:dangerous']);
  assert.deepEqual(await run(pdf(stream(5, '/Type /EmbeddedFile', 'x'), link('(https://example.com)'))), ['pdf-attachment:note']);
  assert.deepEqual(await run(pdf(stream(5, '', program()), link('(notes.txt)'))), ['pdf-attached-program:dangerous']);
  assert.deepEqual(await run(pdf(stream(5, '/Type /EmbeddedFile', 'x'), link('(run.js)'))), ['pdf-attached-program:dangerous']);
  assert.deepEqual(await run(pdf(stream(5, '/Type /EmbeddedFile', 'x'), link('<FEFF0061002E006500780065>'))), ['pdf-attached-program:dangerous']);
});

test('data before and after the document', async () => {
  assert.deepEqual(await run(pdf(), zip()), ['hidden-archive:suspicious']);
  assert.deepEqual(await run('<?php ?>\n', pdf()), ['hidden-script:suspicious']);
  assert.deepEqual(await run(pdf(), '<hta:application>'), ['hidden-hta:dangerous']);
});

test('parts that cannot be read', async () => {
  assert.deepEqual(await run(pdf(object('/Encrypt 8 0 R'))), ['pdf-encrypted:unchecked']);
  assert.deepEqual(await run('%PDF-1.7\nnothing else'), ['damaged:unchecked']);
  assert.deepEqual(await run(pdf('5 0 obj\n<< /Type /ObjStm /Filter /LZWDecode >>\nstream\nxx\nendstream\nendobj\n')), ['pdf-unreadable:unchecked']);
  assert.deepEqual(await run(pdf('5 0 obj\n<< /Type /ObjStm /Filter /FlateDecode >>\nstream\nxx\nendstream\nendobj\n')), ['pdf-unreadable:unchecked']);
});

test('stops decompressing at the limit', async () => {
  const bomb = stream(5, '/Type /ObjStm', Buffer.alloc(21 * 1024 * 1024));
  assert.deepEqual(await run(pdf(bomb)), ['pdf-unreadable:unchecked']);
});
