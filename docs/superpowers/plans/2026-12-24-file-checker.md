# File Checker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Chrome extension that tells you whether a dropped file is disguised or is hiding a program or script.

**Architecture:** The checks are plain JavaScript modules in `extension/engine/`, with no browser extension APIs, so Node can test them. A full-tab page runs them in a worker, one file at a time, and turns finding IDs into sentences.

**Tech Stack:** Chrome Manifest V3, plain JavaScript modules, Node 22 (`node:test`), Playwright (development only).

**Spec:** `docs/superpowers/specs/2026-12-24-file-checker-design.md`

The code in this plan was drafted in a temporary folder, where its unit and browser tests passed.

## Global Constraints

- Four results only: Dangerous, Suspicious, Not fully checked, Nothing found. Never say that a file is safe.
- A failed or stopped check never becomes "Nothing found".
- No permissions, no host permissions, and no network: the policy includes `connect-src 'none'`.
- Names and content from files are only shown with `textContent`. Nothing from a file is run, previewed or saved.
- Limits: 200 MB per file, 20 MB per decompressed stream, 100 MB decompressed per file, 30 seconds per file.
- No build step and no runtime dependencies. The only package is the development dependency `@playwright/test`.
- Test samples are built in memory with harmless fake headers. Never use real malware.
- Node 22 or newer. Chrome 116 or newer.
- **Commit steps run only if the user has asked for commits.** The folder isn't a git repository yet. Commits never include a co-author or AI attribution line.
- Run every command from the `file-checker` folder.

## Decided while planning

- **Two small extra files:** `engine/bytes.js` holds byte helpers that five modules share, and `ui/messages.js` holds the wording so a test can check that every finding has a sentence.
- **One finding instead of two** when a `.jpg` is another image type. Its sentence covers both the note and "Not fully checked".
- **A JPG or PDF under another extension** (such as a JPG named `.png`) gets a note and the full check. The spec didn't cover this.
- **`details` was dropped** from findings because nothing uses it.
- **No icon yet.** Chrome shows a letter until the final name and logo are chosen.

## File structure

```
file-checker/
  extension/                 "Load unpacked" points here
    manifest.json
    background.js            opens the page
    engine/
      bytes.js               byte helpers
      programs.js            finds and validates Windows programs
      type.js                identifies content
      name.js                name tricks
      extras.js              checks data outside the picture or document
      jpeg.js                JPG structure
      pdf.js                 PDF names, streams and attachments
      check.js               runs everything and picks the result
    ui/
      page.html, page.css, page.js, worker.js, messages.js
  test/
    samples.js               builds harmless samples
    *.test.js                unit tests
    e2e/page.spec.js         browser tests
    real/run.js              measures false alarms
```

---

### Task 1: Identify content and find programs

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `test/samples.js`
- Test: `test/type.test.js`
- Create: `extension/engine/bytes.js`
- Create: `extension/engine/programs.js`
- Create: `extension/engine/type.js`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `bytes.js`: `latin1(bytes)`, `startsWith(bytes, text, at = 0)`, `find(bytes, text, from = 0)`, `findLast(bytes, text)`, `u16(bytes, at)`, `u32(bytes, at)`. Searches return -1 when nothing matches.
  - `programs.js`: `isWindowsProgramAt(bytes, at)`, `findWindowsProgram(bytes)` (position or -1)
  - `type.js`: `identify(bytes)` (a type name such as `jpeg`, or `unknown`), `pdfHeader(bytes)` (position or -1), and the sets `PROGRAMS`, `ARCHIVES`, `IMAGES`
  - `samples.js`: `bytes(...parts)`, `program()`, `jpeg({ exif, comment, pixels })`, `zip()`, `mp4()`, `stream(number, dictionary, data, { compress })`, `pdf(...objects)`

- [ ] **Step 1: Create the setup files**

**`package.json`**

```json
{
  "name": "file-checker",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test \"test/*.test.js\"",
    "test:e2e": "playwright test",
    "test:real": "node test/real/run.js"
  },
  "engines": {
    "node": ">=22"
  },
  "devDependencies": {
    "@playwright/test": "^1.66.0"
  }
}
```

**`.gitignore`**

```text
node_modules/
test-results/
playwright-report/
.superpowers/
```

**`test/samples.js`**

```js
// Builds small, harmless samples in memory. The "programs" are empty headers that can't run.
import { deflateSync } from 'node:zlib';

export const bytes = (...parts) =>
  new Uint8Array(Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p)))));

export function program() {
  const out = Buffer.alloc(256);
  out.write('MZ', 0, 'latin1');
  out.writeUInt32LE(128, 60);
  out.write('PE\0\0', 128, 'latin1');
  out.writeUInt16LE(0x8664, 132);
  return out;
}

const segment = (marker, data) => {
  const body = bytes(data);
  return bytes([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255], body);
};

export const jpeg = ({ exif = '', comment = '', pixels = 'pixels' } = {}) =>
  bytes(
    [0xff, 0xd8],
    segment(0xe0, 'JFIF\0'),
    exif ? segment(0xe1, bytes('Exif\0\0', exif)) : '',
    comment ? segment(0xfe, comment) : '',
    segment(0xda, '\0\0'),
    pixels,
    [0xff, 0x00, 0xff, 0xd0, 0x11, 0xff, 0xd9],
  );

export function zip() {
  const out = Buffer.alloc(35);
  out.write('PK\x03\x04', 0, 'latin1');
  out[4] = 20;
  out.writeUInt16LE(5, 26);
  out.write('a.txt', 30, 'latin1');
  return out;
}

export const mp4 = () => bytes([0, 0, 0, 24], 'ftypmp42', 'video data');

export const stream = (number, dictionary, data, { compress = true } = {}) => {
  const body = compress ? deflateSync(bytes(data)) : bytes(data);
  return bytes(`${number} 0 obj\n<< ${dictionary} /Length ${body.length}${compress ? ' /Filter /FlateDecode' : ''} >>\nstream\n`, body, '\nendstream\nendobj\n');
};

export const pdf = (...objects) =>
  bytes('%PDF-1.7\n', '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', ...objects, 'trailer\n<< /Root 1 0 R >>\nstartxref\n0\n%%EOF\n');
```

- [ ] **Step 2: Write the failing test**

**`test/type.test.js`**

```js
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
```

- [ ] **Step 3: Run it and see it fail**

Run: `node --test test/type.test.js`

Expected: FAIL with `ERR_MODULE_NOT_FOUND`, because the code does not exist yet.

- [ ] **Step 4: Write the code**

**`extension/engine/bytes.js`**

```js
// Text arguments use one character per byte, so '\x7fELF' means 7F 45 4C 46.
const decoder = new TextDecoder('latin1');
export const latin1 = (bytes) => decoder.decode(bytes);

export function startsWith(bytes, text, at = 0) {
  for (let i = 0; i < text.length; i++) if (bytes[at + i] !== text.charCodeAt(i)) return false;
  return true;
}

export function find(bytes, text, from = 0) {
  const first = text.charCodeAt(0);
  let at = bytes.indexOf(first, from);
  while (at !== -1 && !startsWith(bytes, text, at)) at = bytes.indexOf(first, at + 1);
  return at;
}

export function findLast(bytes, text) {
  for (let at = bytes.length - text.length; at >= 0; at--) if (startsWith(bytes, text, at)) return at;
  return -1;
}

export const u16 = (bytes, at) => bytes[at] | (bytes[at + 1] << 8);
export const u32 = (bytes, at) => (u16(bytes, at) | (u16(bytes, at + 2) << 16)) >>> 0;
```

**`extension/engine/programs.js`**

```js
import { find, startsWith, u16, u32 } from './bytes.js';

// x86, x64, ARM64, ARM, ARM Thumb-2, Itanium
const MACHINES = new Set([0x14c, 0x8664, 0xaa64, 0x1c0, 0x1c4, 0x200]);

// "MZ" is only two bytes and often appears by chance, so follow its pointer to the real header.
export function isWindowsProgramAt(bytes, at) {
  if (!startsWith(bytes, 'MZ', at) || at + 64 > bytes.length) return false;
  const pe = at + u32(bytes, at + 60);
  return pe + 24 <= bytes.length && startsWith(bytes, 'PE\0\0', pe) && MACHINES.has(u16(bytes, pe + 4));
}

export function findWindowsProgram(bytes) {
  let at = find(bytes, 'MZ');
  while (at !== -1 && !isWindowsProgramAt(bytes, at)) at = find(bytes, 'MZ', at + 1);
  return at;
}
```

**`extension/engine/type.js`**

```js
import { find, latin1, startsWith } from './bytes.js';
import { isWindowsProgramAt } from './programs.js';

const SIGNATURES = [
  ['linux', '\x7fELF'],
  ['mac', '\xfe\xed\xfa\xce'],
  ['mac', '\xfe\xed\xfa\xcf'],
  ['mac', '\xce\xfa\xed\xfe'],
  ['mac', '\xcf\xfa\xed\xfe'],
  ['mac', '\xca\xfe\xba\xbe'], // also a compiled Java class
  ['shortcut', 'L\0\0\0\x01\x14\x02\0'],
  ['jpeg', '\xff\xd8\xff'],
  ['png', '\x89PNG\r\n\x1a\n'],
  ['gif', 'GIF8'],
  ['tiff', 'II*\0'],
  ['tiff', 'MM\0*'],
  ['bmp', 'BM'],
  ['zip', 'PK\x03\x04'],
  ['rar', 'Rar!\x1a\x07'],
  ['7z', '7z\xbc\xaf\x27\x1c'],
  ['gzip', '\x1f\x8b'],
  ['ole', '\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'], // old Office files and MSI installers
];

export const PROGRAMS = new Set(['windows', 'linux', 'mac', 'shortcut']);
export const ARCHIVES = new Set(['zip', 'rar', '7z', 'gzip']);
export const IMAGES = new Set(['jpeg', 'png', 'gif', 'tiff', 'bmp', 'webp', 'heif']);

// PDF readers accept a header anywhere in the first 1,024 bytes.
export const pdfHeader = (bytes) => find(bytes.subarray(0, 1024), '%PDF-');

export function identify(bytes) {
  if (isWindowsProgramAt(bytes, 0)) return 'windows';
  const match = SIGNATURES.find(([, signature]) => startsWith(bytes, signature));
  if (match) return match[0];
  if (startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8)) return 'webp';
  if (startsWith(bytes, 'ftyp', 4)) {
    return /^(?:hei|hev|mif1|msf1|avi[fs])/.test(latin1(bytes.subarray(8, 12))) ? 'heif' : 'mp4';
  }
  if (/^(?:ï»¿)?\s*<(?:!doctype html|html|head|script|hta:)/i.test(latin1(bytes.subarray(0, 512)))) return 'html';
  return pdfHeader(bytes) === -1 ? 'unknown' : 'pdf';
}
```

- [ ] **Step 5: Run it and see it pass**

Run: `node --test test/type.test.js`

Expected: 4 tests pass.

- [ ] **Step 6: Commit, only if the user has asked for commits**

```bash
git add package.json .gitignore test/samples.js test/type.test.js extension/engine/bytes.js extension/engine/programs.js extension/engine/type.js
git commit -m "feat: identify content and find programs"
```

### Task 2: Check file names

**Files:**
- Test: `test/name.test.js`
- Create: `extension/engine/name.js`

**Interfaces:**
- Consumes: nothing
- Produces: `checkName(name, add)`, `extension(name)` (lowercase, or an empty string), `isRunnable(name)`, `isDocument(name)`. Checks report through `add(id, level)`, where `level` is `dangerous`, `suspicious`, `unchecked` or `note`.

- [ ] **Step 1: Write the failing test**

**`test/name.test.js`**

```js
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
  assert.deepEqual(run('photo\u202e.jpg'), ['name-direction:suspicious']);
});

test('ordinary names', () => {
  for (const name of ['setup.exe', 'pdf.js', 'report.final.pdf', 'archive.tar.gz', 'my   photo.jpg', 'صورة.jpg', 'README', '']) {
    assert.deepEqual(run(name), [], name);
  }
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --test test/name.test.js`

Expected: FAIL with `ERR_MODULE_NOT_FOUND`, because the code does not exist yet.

- [ ] **Step 3: Write the code**

**`extension/engine/name.js`**

```js
const words = (text) => new Set(text.split(' '));
const RUNNABLE = words('exe scr com pif cpl msi bat cmd ps1 vbs vbe js jse wsf hta lnk jar');
const DOCUMENT = words(
  'jpg jpeg jpe jfif png gif webp bmp tif tiff heic heif avif svg mp4 mov avi mkv webm mp3 wav m4a flac ogg ' +
    'pdf doc docx xls xlsx ppt pptx odt ods odp rtf txt csv',
);
// Characters that change text direction. "photo\u202Egpj.exe" is shown as "photoexe.jpg".
const DIRECTION = /[\u202a-\u202e\u2066-\u2069]/g;

// Windows ignores spaces and dots at the end of a name.
const clean = (name) => name.replace(DIRECTION, '').replace(/[\s.]+$/, '');

export const extension = (name) => /\.([^.]+)$/.exec(clean(name))?.[1].toLowerCase() ?? '';
export const isRunnable = (name) => RUNNABLE.has(extension(name));
export const isDocument = (name) => DOCUMENT.has(extension(name));

export function checkName(name, add) {
  const runnable = isRunnable(name);
  if (name.search(DIRECTION) !== -1) add('name-direction', runnable ? 'dangerous' : 'suspicious');
  if (!runnable) return;
  const shown = clean(name);
  if (/\s{3,}\.[^.]+$/.test(shown)) add('name-spaces', 'dangerous');
  // Browsers rename repeated downloads to "invoice.pdf (1).exe".
  const before = shown.replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, '');
  if (isDocument(before)) add('name-double', 'dangerous');
}
```

- [ ] **Step 4: Run it and see it pass**

Run: `node --test test/name.test.js`

Expected: 4 tests pass.

- [ ] **Step 5: Commit, only if the user has asked for commits**

```bash
git add test/name.test.js extension/engine/name.js
git commit -m "feat: check file names"
```

### Task 3: Check JPG files

**Files:**
- Test: `test/jpeg.test.js`
- Create: `extension/engine/extras.js`
- Create: `extension/engine/jpeg.js`

**Interfaces:**
- Consumes: `bytes.js` and `identify` from Task 1
- Produces: `checkJpeg(bytes, add)`; `extras.js`: `checkScripts(bytes, add)` (true if it found one), `checkLeftover(bytes, add)`, `skipPadding(bytes, at)`. Checks report through `add(id, level)`, where `level` is `dangerous`, `suspicious`, `unchecked` or `note`.

- [ ] **Step 1: Write the failing test**

**`test/jpeg.test.js`**

```js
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
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --test test/jpeg.test.js`

Expected: FAIL with `ERR_MODULE_NOT_FOUND`, because the code does not exist yet.

- [ ] **Step 3: Write the code**

**`extension/engine/extras.js`**

```js
import { find, u16 } from './bytes.js';
import { identify } from './type.js';

function hasText(bytes, text) {
  for (let at = bytes.indexOf(0x3c); at !== -1; at = bytes.indexOf(0x3c, at + 1)) {
    let i = 1;
    while (i < text.length && String.fromCharCode(bytes[at + i]).toLowerCase() === text[i]) i++;
    if (i === text.length) return true;
  }
  return false;
}

export function checkScripts(bytes, add) {
  if (hasText(bytes, '<hta:application')) add('hidden-hta', 'dangerous');
  else if (hasText(bytes, '<?php') || hasText(bytes, '<script')) add('hidden-script', 'suspicious');
  else return false;
  return true;
}

function hasZip(bytes) {
  for (let at = find(bytes, 'PK\x03\x04'); at !== -1; at = find(bytes, 'PK\x03\x04', at + 1)) {
    const version = bytes[at + 4];
    const method = u16(bytes, at + 8);
    const nameLength = u16(bytes, at + 26);
    const known = [0, 8, 9, 12, 14, 93, 95, 98, 99].includes(method);
    if (version >= 10 && version <= 63 && known && nameLength > 0 && at + 30 + nameLength <= bytes.length) return true;
  }
  return false;
}

export function skipPadding(bytes, at) {
  while (at < bytes.length && [0, 9, 10, 13, 32].includes(bytes[at])) at++;
  return at;
}

// Checks data that sits outside the picture or document. It must start after any padding.
export function checkLeftover(bytes, add) {
  if (bytes.length === 0) return;
  const type = identify(bytes);
  let found = checkScripts(bytes, add);
  if (type === 'linux' || type === 'mac') {
    add('hidden-program', 'dangerous');
    found = true;
  }
  if (hasZip(bytes) || find(bytes, 'Rar!\x1a\x07') !== -1 || find(bytes, '7z\xbc\xaf\x27\x1c') !== -1) {
    add('hidden-archive', 'suspicious');
    found = true;
  }
  if (found) return;
  // Skipping padding also skips the zeros a video starts with, so "ftyp" can be earlier than usual.
  if (find(bytes.subarray(0, 8), 'ftyp') !== -1) add('extra-video', 'note');
  else if (type !== 'windows') add('extra-unknown', 'unchecked');
}
```

**`extension/engine/jpeg.js`**

```js
import { startsWith } from './bytes.js';
import { checkLeftover, checkScripts, skipPadding } from './extras.js';

// Follows the picture from marker to marker. Searching for FF D9 would stop at an embedded thumbnail.
// `end` is null when the structure is damaged.
export function walkJpeg(bytes, start) {
  const metadata = [];
  let at = start + 2;
  while (at + 1 < bytes.length && bytes[at] === 0xff) {
    while (bytes[at + 1] === 0xff) at++;
    const marker = bytes[at + 1];
    at += 2;
    if (marker === 0xd9) return { end: at, metadata };
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = (bytes[at] << 8) | bytes[at + 1];
    if (!(length >= 2 && at + length <= bytes.length)) break;
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) metadata.push(bytes.subarray(at + 2, at + length));
    at += length;
    if (marker === 0xda) at = skipPixels(bytes, at);
  }
  return { end: null, metadata };
}

// Inside the pixels, FF is always followed by 00 or a restart marker (D0 to D7).
function skipPixels(bytes, at) {
  for (at = bytes.indexOf(0xff, at); at !== -1; at = bytes.indexOf(0xff, at + 1)) {
    const next = bytes[at + 1];
    if (next !== 0 && !(next >= 0xd0 && next <= 0xd7)) return at;
  }
  return bytes.length;
}

export function checkJpeg(bytes, add) {
  let start = 0;
  for (;;) {
    const { end, metadata } = walkJpeg(bytes, start);
    for (const part of metadata) checkScripts(part, add);
    if (end === null) return add('damaged', 'unchecked');
    const next = skipPadding(bytes, end);
    if (next === bytes.length) {
      if (next > end) add('extra-padding', 'note');
      return;
    }
    // Some phones store a second picture, so check that one and whatever follows it too.
    if (!startsWith(bytes, '\xff\xd8\xff', next)) return checkLeftover(bytes.subarray(next), add);
    add('extra-picture', 'note');
    start = next;
  }
}
```

- [ ] **Step 4: Run it and see it pass**

Run: `node --test test/jpeg.test.js`

Expected: 6 tests pass.

- [ ] **Step 5: Commit, only if the user has asked for commits**

```bash
git add test/jpeg.test.js extension/engine/extras.js extension/engine/jpeg.js
git commit -m "feat: check JPG files"
```

### Task 4: Check PDF files

**Files:**
- Test: `test/pdf.test.js`
- Create: `extension/engine/pdf.js`

**Interfaces:**
- Consumes: `bytes.js`, `identify` and `PROGRAMS` from Task 1; `isRunnable` from Task 2; `checkLeftover` and `skipPadding` from Task 3
- Produces: `await checkPdf(bytes, header, add)`, where `header` comes from `pdfHeader(bytes)`. Checks report through `add(id, level)`, where `level` is `dangerous`, `suspicious`, `unchecked` or `note`.

- [ ] **Step 1: Write the failing test**

**`test/pdf.test.js`**

```js
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPdf } from '../extension/engine/pdf.js';
import { pdfHeader } from '../extension/engine/type.js';
import { bytes, pdf, program, stream, zip } from './samples.js';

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

test('actions and scripts', async () => {
  assert.deepEqual(await run(pdf(object('/S /Launch'))), ['pdf-launch:suspicious']);
  assert.deepEqual(await run(pdf(object('/OpenAction << /S /Launch >>'))), ['pdf-launch-auto:dangerous']);
  assert.deepEqual(await run(pdf(object('/S /JavaScript /JS (x)'))), ['pdf-script:note']);
  assert.deepEqual(await run(pdf(object('/AA << /S /JavaScript >>'))), ['pdf-script-auto:suspicious']);
  assert.deepEqual(await run(pdf(object('/Subtype /RichMedia'))), ['pdf-media:suspicious']);
});

test('names inside compressed object streams', async () => {
  assert.deepEqual(await run(pdf(stream(5, '/Type /ObjStm', '<< /OpenAction << /S /Launch >> >>'))), ['pdf-launch-auto:dangerous']);
});

test('disguised names', async () => {
  assert.deepEqual(await run(pdf(object('/S /J#61vaScript'))), ['pdf-disguised-name:suspicious', 'pdf-script:note']);
  assert.deepEqual(await run(pdf(object('/My#20Name /Type'))), []);
});

test('attachments', async () => {
  const link = (name) => object(`/Type /Filespec /F ${name} /EF << /F 5 0 R >>`);
  assert.deepEqual(await run(pdf(stream(5, '/Type /EmbeddedFile', 'notes'), link('(notes.txt)'))), ['pdf-attachment:note']);
  assert.deepEqual(await run(pdf(stream(5, '/Type /EmbeddedFile', program()), link('(notes.txt)'))), ['pdf-attached-program:dangerous']);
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
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --test test/pdf.test.js`

Expected: FAIL with `ERR_MODULE_NOT_FOUND`, because the code does not exist yet.

- [ ] **Step 3: Write the code**

**`extension/engine/pdf.js`**

```js
import { find, findLast, latin1, startsWith } from './bytes.js';
import { checkLeftover, skipPadding } from './extras.js';
import { isRunnable } from './name.js';
import { identify, PROGRAMS } from './type.js';

const MB = 1024 * 1024;
const LIMITS = { stream: 20 * MB, total: 100 * MB };
const RISKY = new Set(['Launch', 'JavaScript', 'JS', 'RichMedia', 'OpenAction', 'AA', 'EmbeddedFile']);
const NAME = /\/([^\s/<>[\](){}%]+)/g;

// "J#61vaScript" is another way to write "JavaScript".
const decodeName = (text) => text.replace(/#([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
const decodeNames = (text) => text.replace(NAME, decodeName);
const isSpace = (byte) => [0, 9, 10, 12, 13, 32].includes(byte);

// Splits the document into the text outside streams and the streams themselves.
function split(bytes, start, end) {
  const text = [];
  const streams = [];
  let damaged = false;
  let from = start;
  let at = find(bytes, 'stream', from);
  while (at !== -1 && at < end) {
    let before = at - 1;
    while (before > from && isSpace(bytes[before])) before--;
    const data = at + 6 + (startsWith(bytes, '\r\n', at + 6) ? 2 : 1);
    const opens = startsWith(bytes, '>>', before - 1) && (bytes[at + 6] === 10 || bytes[at + 6] === 13);
    if (!opens) {
      at = find(bytes, 'stream', at + 6);
      continue;
    }
    const close = find(bytes, 'endstream', data);
    if (close === -1) {
      damaged = true;
      break;
    }
    const outside = latin1(bytes.subarray(from, at));
    text.push(outside);
    const object = outside.lastIndexOf(' obj');
    streams.push({
      number: /(\d+)\s+\d+$/.exec(outside.slice(Math.max(0, object - 30), Math.max(0, object)))?.[1],
      dictionary: decodeNames(outside.slice(object + 1)),
      data: bytes.subarray(data, close),
    });
    from = close + 9;
    at = find(bytes, 'stream', from);
  }
  text.push(latin1(bytes.subarray(from, end)));
  return { text: text.join('\n'), streams, damaged };
}

function filters(dictionary) {
  const value = /\/Filter\s*(\[[^\]]*\]|\/[^\s/<>[\](){}%]+|\d+\s+\d+\s+R)/.exec(dictionary)?.[1];
  if (!value) return [];
  return value.match(/[A-Za-z0-9]+/g) ?? [];
}

async function inflate(data, limit) {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

// Returns null when the stream can't be read or is over the limit.
async function decode({ dictionary, data }, budget) {
  const used = filters(dictionary);
  if (used.length === 0) return data;
  if (used.length > 1 || used[0] !== 'FlateDecode' || /\/Predictor\s+(?!1\b)\d/.test(dictionary)) return null;
  // The line break before "endstream" isn't part of the data, but some files leave it out.
  const length = Number(/\/Length\s+(\d+)(?!\s+\d+\s+R)\b/.exec(dictionary)?.[1]);
  const lineBreak = startsWith(data, '\r\n', data.length - 2) ? 2 : 1;
  for (const size of new Set([length, data.length - lineBreak, data.length])) {
    if (!(size > 0 && size <= data.length)) continue;
    try {
      const out = await inflate(data.subarray(0, size), Math.min(LIMITS.stream, budget.left));
      if (out) budget.left -= out.length;
      return out;
    } catch {
      // Try the next possible length.
    }
  }
  return null;
}

// File names given to attachments: /F (name) or /UF <hex>.
function attachmentNames(text) {
  const names = [];
  for (const [, plain] of text.matchAll(/\/U?F\s*\(((?:\\[\s\S]|[^\\)])*)\)/g)) {
    names.push(plain.replace(/\\([0-7]{1,3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8))));
  }
  for (const [, hex] of text.matchAll(/\/U?F\s*<([0-9a-f\s]+)>/gi)) {
    names.push(hex.replace(/\s/g, '').replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16))));
  }
  return names.map((name) => name.replaceAll('\0', '')); // names are often stored as UTF-16
}

export async function checkPdf(bytes, header, add) {
  const before = skipPadding(bytes, 0);
  if (before < header) checkLeftover(bytes.subarray(before, header), add);

  const lastEof = findLast(bytes, '%%EOF');
  const end = lastEof > header ? lastEof + 5 : bytes.length;
  if (end < bytes.length) checkLeftover(bytes.subarray(skipPadding(bytes, end)), add);

  const { text: outside, streams, damaged } = split(bytes, header, end);
  if (damaged || lastEof <= header) add('damaged', 'unchecked');

  const budget = { left: LIMITS.total };
  let text = outside;
  let unreadable = false;
  for (const stream of streams.filter((s) => /\/ObjStm\b/.test(s.dictionary))) {
    const out = await decode(stream, budget);
    if (out) text += '\n' + latin1(out);
    else unreadable = true;
  }

  const names = new Set();
  for (const [, raw] of text.matchAll(NAME)) {
    const name = decodeName(raw);
    names.add(name);
    if (raw !== name && RISKY.has(name)) add('pdf-disguised-name', 'suspicious');
  }
  text = decodeNames(text);

  const automatic = names.has('OpenAction') || names.has('AA');
  if (names.has('Launch')) add(automatic ? 'pdf-launch-auto' : 'pdf-launch', automatic ? 'dangerous' : 'suspicious');
  if (names.has('JavaScript') || names.has('JS')) add(automatic ? 'pdf-script-auto' : 'pdf-script', automatic ? 'suspicious' : 'note');
  if (names.has('RichMedia')) add('pdf-media', 'suspicious');

  // An attachment is marked as one, or an /EF entry points to it.
  const attached = new Set([...text.matchAll(/\/EF\s*<<([^>]*)>>/g)].flatMap(([, entry]) => [...entry.matchAll(/(\d+)\s+\d+\s+R/g)].map((m) => m[1])));
  const attachments = streams.filter((s) => /\/EmbeddedFile\b/.test(s.dictionary) || attached.has(s.number));
  if (attachments.length > 0) {
    let program = attachmentNames(text).some(isRunnable);
    for (const stream of attachments) {
      const out = await decode(stream, budget);
      if (!out) unreadable = true;
      else if (PROGRAMS.has(identify(out))) program = true;
    }
    add(program ? 'pdf-attached-program' : 'pdf-attachment', program ? 'dangerous' : 'note');
  }

  if (names.has('Encrypt')) add('pdf-encrypted', 'unchecked');
  else if (unreadable) add('pdf-unreadable', 'unchecked');
}
```

- [ ] **Step 4: Run it and see it pass**

Run: `node --test test/pdf.test.js`

Expected: 8 tests pass.

- [ ] **Step 5: Commit, only if the user has asked for commits**

```bash
git add test/pdf.test.js extension/engine/pdf.js
git commit -m "feat: check PDF files"
```

### Task 5: Combine the checks into one result

**Files:**
- Test: `test/check.test.js`
- Create: `extension/engine/check.js`

**Interfaces:**
- Consumes: everything from Tasks 1 to 4
- Produces: `await check({ name, bytes }, onFinding)`, which returns `{ result, type, sha256, findings: [{ id, level, offset? }] }`, and `resultOf(findings)`, which returns `dangerous`, `suspicious`, `unchecked` or `nothing`

- [ ] **Step 1: Write the failing test**

**`test/check.test.js`**

```js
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
  assert.deepEqual(await run('invoice.pdf.exe', program()), ['dangerous', 'name-double', 'open-program']);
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
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm test`

Expected: FAIL with `ERR_MODULE_NOT_FOUND`, because the code does not exist yet.

- [ ] **Step 3: Write the code**

**`extension/engine/check.js`**

```js
import { startsWith } from './bytes.js';
import { checkJpeg } from './jpeg.js';
import { checkName, extension, isDocument } from './name.js';
import { checkPdf } from './pdf.js';
import { findWindowsProgram } from './programs.js';
import { ARCHIVES, identify, IMAGES, pdfHeader, PROGRAMS } from './type.js';

const EXPECTED = { jpg: 'jpeg', jpeg: 'jpeg', jpe: 'jpeg', jfif: 'jpeg', pdf: 'pdf' };

export function resultOf(findings) {
  return ['dangerous', 'suspicious', 'unchecked'].find((level) => findings.some((f) => f.level === level)) ?? 'nothing';
}

function compareType(name, type, add) {
  const expected = EXPECTED[extension(name)];
  if (PROGRAMS.has(type)) {
    if (isDocument(name)) add('disguised-program', 'dangerous');
    else add('open-program', 'unchecked');
  } else if (type === expected) {
    return;
  } else if (!expected) {
    if (type === 'jpeg' || type === 'pdf') add('different-type', 'note');
    else add('basic-only', 'unchecked');
  } else if (type === 'jpeg' || type === 'pdf' || type === 'html' || type === 'ole' || ARCHIVES.has(type)) {
    add('wrong-type', 'suspicious');
  } else if (IMAGES.has(type)) {
    add('other-image', 'unchecked');
  } else {
    add('unrecognized', 'unchecked');
  }
}

export async function check({ name, bytes }, onFinding = () => {}) {
  const findings = [];
  const add = (id, level, offset) => {
    if (findings.some((f) => f.id === id)) return;
    const finding = offset === undefined ? { id, level } : { id, level, offset };
    findings.push(finding);
    onFinding(finding);
  };

  checkName(name, add);
  const type = identify(bytes);
  if (bytes.length === 0) {
    add('empty', 'unchecked');
  } else {
    compareType(name, type, add);
    try {
      const jpeg = startsWith(bytes, '\xff\xd8\xff');
      const header = pdfHeader(bytes);
      if (jpeg || header !== -1) {
        const program = findWindowsProgram(bytes);
        if (program > 0) add('hidden-program', 'dangerous', program);
      }
      if (jpeg) checkJpeg(bytes, add);
      if (header !== -1) await checkPdf(bytes, header, add);
    } catch {
      add('check-failed', 'unchecked');
    }
  }

  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const sha256 = [...hash].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { result: resultOf(findings), type, sha256, findings };
}
```

- [ ] **Step 4: Run it and see it pass**

Run: `npm test`

Expected: every test passes.

- [ ] **Step 5: Commit, only if the user has asked for commits**

```bash
git add test/check.test.js extension/engine/check.js
git commit -m "feat: combine the checks into one result"
```

### Task 6: Add the extension page

**Files:**
- Test: `test/messages.test.js`
- Create: `extension/manifest.json`
- Create: `extension/background.js`
- Create: `extension/ui/messages.js`
- Create: `extension/ui/worker.js`
- Create: `extension/ui/page.html`
- Create: `extension/ui/page.css`
- Create: `extension/ui/page.js`

**Interfaces:**
- Consumes: `check` and `resultOf` from Task 5
- Produces: `RESULTS` and `MESSAGES` in `messages.js`; a page with `#files`, `#message` and `#results`, where each file is a list item with an `h2` name and a `.result`

- [ ] **Step 1: Write the failing test**

**`test/messages.test.js`**

```js
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { MESSAGES } from '../extension/ui/messages.js';

test('every finding has a message, and every message is used', () => {
  const read = (folder) =>
    readdirSync(new URL(`../extension/${folder}/`, import.meta.url))
      .filter((name) => name.endsWith('.js') && name !== 'messages.js')
      .map((name) => readFileSync(new URL(`../extension/${folder}/${name}`, import.meta.url), 'utf8'))
      .join('\n');
  const code = read('engine') + read('ui');
  const used = new Set();
  for (const [call] of code.matchAll(/(?<![.\w])(?:add|finish)\([^\n]*/g)) {
    for (const [, id] of call.matchAll(/'([a-z]+(?:-[a-z]+)*)'/g)) used.add(id);
  }
  for (const [, id] of code.matchAll(/id: '([a-z-]+)'/g)) used.add(id);
  for (const level of ['dangerous', 'suspicious', 'unchecked', 'note']) used.delete(level);
  assert.deepEqual([...used].sort(), Object.keys(MESSAGES).sort());
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm test`

Expected: FAIL with `ERR_MODULE_NOT_FOUND`, because the code does not exist yet.

- [ ] **Step 3: Write the code**

**`extension/manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "File Checker",
  "description": "Checks whether a file is pretending to be something else or hiding a program or script. Works offline.",
  "version": "0.1.0",
  "minimum_chrome_version": "116",
  "background": {
    "service_worker": "background.js"
  },
  "action": {
    "default_title": "File Checker"
  },
  "content_security_policy": {
    "extension_pages": "default-src 'none'; script-src 'self'; style-src 'self'; worker-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
  }
}
```

**`extension/background.js`**

```js
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: 'ui/page.html' }));
```

**`extension/ui/messages.js`**

```js
export const RESULTS = {
  dangerous: 'Dangerous',
  suspicious: 'Suspicious',
  unchecked: 'Not fully checked',
  nothing: 'Nothing found',
};

export const MESSAGES = {
  'name-direction': 'The name contains hidden characters that can make it look like a different type of file.',
  'name-spaces': 'The name uses a long gap to push its real ending out of view.',
  'name-double': 'The name looks like a document or picture, but the file would run as a program or script.',
  'disguised-program': 'This is a program or shortcut, but its name says it is something else.',
  'open-program': "This is a program, and it isn't disguised. Use your antivirus to check it.",
  'wrong-type': "The content doesn't match the name. It is a different type of file.",
  'different-type': "The content is a JPG or PDF, but the name says something else. The content was checked.",
  'other-image': 'This is another type of image, often just renamed. Only its name and type were checked.',
  unrecognized: "This doesn't look like the type of file its name says. It may be damaged.",
  'basic-only': 'Only the name and type were checked. Full checks cover JPG and PDF files.',
  'hidden-program': 'There is a program hidden inside this file.',
  'hidden-hta': 'There is a Windows script application hidden inside this file.',
  'hidden-script': 'There is script code where it would not normally be.',
  'hidden-archive': 'There is an archive, such as a ZIP, attached to this file.',
  'extra-picture': 'There is a second picture attached. Some phones add one.',
  'extra-video': 'There is a video clip attached. Some phones add one.',
  'extra-padding': 'There is empty space after the picture. This is harmless.',
  'extra-unknown': "There is extra data outside the picture or document that this tool doesn't recognize.",
  'pdf-launch-auto': 'This PDF contains an instruction to open a program or file, and an action that runs automatically.',
  'pdf-launch': 'This PDF contains an instruction to open a program or file.',
  'pdf-script-auto': 'This PDF contains a script and an action that runs automatically.',
  'pdf-script': 'This PDF contains a script. Some forms use them.',
  'pdf-media': 'This PDF contains embedded media, which is rare in ordinary documents.',
  'pdf-disguised-name': 'This PDF disguises the name of a risky feature.',
  'pdf-attached-program': 'This PDF has a program or script attached.',
  'pdf-attachment': 'This PDF has another file attached.',
  'pdf-encrypted': "This PDF is encrypted, so some of it couldn't be checked.",
  'pdf-unreadable': "Some compressed parts of this PDF couldn't be read.",
  damaged: "The file is damaged or incomplete, so some of it couldn't be checked.",
  'check-failed': 'Something went wrong during the check.',
  empty: 'This file is empty.',
  'too-large': 'This file is over 200 MB, which is too large to check.',
  unreadable: "This file couldn't be read.",
  'timed-out': 'The check took too long and was stopped.',
};
```

**`extension/ui/worker.js`**

```js
import { check } from '../engine/check.js';

onmessage = async ({ data: file }) => {
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    postMessage({ finding: { id: 'unreadable', level: 'unchecked' } });
    postMessage({ done: true });
    return;
  }
  const { sha256 } = await check({ name: file.name, bytes }, (finding) => postMessage({ finding }));
  postMessage({ done: true, sha256 });
};
```

**`extension/ui/page.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width">
    <title>File Checker</title>
    <link rel="stylesheet" href="page.css">
    <script type="module" src="page.js"></script>
  </head>
  <body>
    <main>
      <h1>File Checker</h1>
      <p>Finds files that pretend to be something else, or hide a program or script. Your files stay on this computer.</p>
      <label id="drop">
        <strong>Drop files here, or choose them</strong>
        <span>JPG and PDF files get a full check. Other files get a name and type check.</span>
        <input id="files" type="file" multiple>
      </label>
      <p id="message" role="alert"></p>
      <ul id="results" aria-live="polite"></ul>
    </main>
  </body>
</html>
```

**`extension/ui/page.css`**

```css
:root {
  color-scheme: light dark;
  --line: light-dark(#c8ccd2, #454b54);
  --muted: light-dark(#59616b, #a5adb8);
  --dangerous: light-dark(#b3261e, #ff8a80);
  --suspicious: light-dark(#8a5000, #ffb95c);
  --unchecked: light-dark(#59616b, #b4bcc7);
  --nothing: light-dark(#1b6b3a, #7ddb9b);
  font: 16px/1.5 system-ui, sans-serif;
}
main { max-width: 42rem; margin: 0 auto; padding: 2rem 1rem; }
h1 { margin: 0; font-size: 1.75rem; }
#drop { display: grid; gap: 0.5rem; padding: 2rem; border: 2px dashed var(--line); border-radius: 8px; cursor: pointer; }
#drop:hover, #drop:focus-within, .dragging #drop { border-color: currentColor; }
#drop span, .small { color: var(--muted); font-size: 0.875rem; }
#results { display: grid; gap: 1rem; padding: 0; list-style: none; }
#results > li { padding: 1rem; border: 1px solid var(--line); border-radius: 8px; }
#results h2 { margin: 0; font-size: 1rem; overflow-wrap: anywhere; }
#results h2 bdi { white-space: pre-wrap; }
.result { margin: 0.25rem 0; font-size: 1.25rem; font-weight: 700; }
.dangerous { color: var(--dangerous); }
.suspicious { color: var(--suspicious); }
.unchecked { color: var(--unchecked); }
.nothing { color: var(--nothing); }
```

**`extension/ui/page.js`**

```js
import { resultOf } from '../engine/check.js';
import { MESSAGES, RESULTS } from './messages.js';

const MAX_SIZE = 200 * 1024 * 1024;
const TIME_LIMIT = 30_000;
const DIRECTION = /[\u202a-\u202e\u2066-\u2069]/g;
const $ = (id) => document.getElementById(id);

function element(tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

// Never rejects. A check that fails or is stopped keeps whatever it already found.
function run(file) {
  return new Promise((resolve) => {
    const findings = [];
    if (file.size > MAX_SIZE) return resolve({ findings: [{ id: 'too-large', level: 'unchecked' }] });
    const worker = new Worker('worker.js', { type: 'module' });
    const finish = (problem, sha256) => {
      clearTimeout(timer);
      worker.terminate();
      if (problem) findings.push({ id: problem, level: 'unchecked' });
      resolve({ findings, sha256 });
    };
    const timer = setTimeout(() => finish('timed-out'), TIME_LIMIT);
    worker.onerror = () => finish('check-failed');
    worker.onmessage = ({ data }) => (data.done ? finish(null, data.sha256) : findings.push(data.finding));
    worker.postMessage(file);
  });
}

function show(item, { findings, sha256 }) {
  const result = resultOf(findings);
  item.querySelector('.result').replaceWith(element('p', RESULTS[result], `result ${result}`));
  const reasons = document.createElement('ul');
  for (const { id, offset } of findings) {
    reasons.append(element('li', MESSAGES[id] + (offset === undefined ? '' : ` It starts at byte ${offset.toLocaleString()}.`)));
  }
  if (findings.length > 0) item.append(reasons);
  if (result !== 'dangerous') {
    item.append(element('p', "This checks for disguises and hidden content. It can't prove a file is safe.", 'small'));
  }
  if (sha256) {
    const link = element('a', "Look up this file's fingerprint on VirusTotal");
    link.href = `https://www.virustotal.com/gui/file/${sha256}`;
    link.target = '_blank';
    link.rel = 'noreferrer';
    const line = element('p', '', 'small');
    line.append(link, ". The file isn't uploaded.");
    item.append(line);
  }
}

let queue = Promise.resolve();
function add(files) {
  $('message').textContent = '';
  for (const file of files) {
    const item = document.createElement('li');
    const title = document.createElement('h2');
    // Shown without direction characters, so the name can't mislead here too.
    title.append(element('bdi', file.name.replace(DIRECTION, '')));
    item.append(title, element('p', 'Checking…', 'result'));
    $('results').append(item);
    queue = queue.then(async () => show(item, await run(file)));
  }
}

$('files').addEventListener('change', (event) => {
  add([...event.target.files]);
  event.target.value = '';
});

// The whole page accepts drops, because a missed drop would make Chrome open the file.
addEventListener('dragover', (event) => {
  event.preventDefault();
  document.body.classList.add('dragging');
});
addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) document.body.classList.remove('dragging');
});
addEventListener('drop', (event) => {
  event.preventDefault();
  document.body.classList.remove('dragging');
  const items = [...event.dataTransfer.items].filter((item) => item.kind === 'file');
  const folder = items.some((item) => item.webkitGetAsEntry()?.isDirectory);
  add(items.filter((item) => !item.webkitGetAsEntry()?.isDirectory).map((item) => item.getAsFile()).filter(Boolean));
  if (folder) $('message').textContent = 'Choose files, not a folder.';
});
```

- [ ] **Step 4: Run it and see it pass**

Run: `npm test`

Expected: 31 tests pass.

- [ ] **Step 5: Commit, only if the user has asked for commits**

```bash
git add test/messages.test.js extension/manifest.json extension/background.js extension/ui/messages.js extension/ui/worker.js extension/ui/page.html extension/ui/page.css extension/ui/page.js
git commit -m "feat: add the extension page"
```

### Task 7: Test in a real browser

**Files:**
- Create: `playwright.config.js`, `.github/workflows/ci.yml`
- Test: `test/e2e/page.spec.js`

**Interfaces:**
- Consumes: the page from Task 6 and `samples.js` from Task 1
- Produces: `npm run test:e2e`

- [ ] **Step 1: Write the browser tests**

**`playwright.config.js`**

```js
import { defineConfig } from '@playwright/test';

export default defineConfig({ testDir: 'test/e2e', timeout: 60_000, fullyParallel: true, workers: 3 });
```

**`test/e2e/page.spec.js`**

```js
import { chromium, expect, test as base } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bytes, jpeg, pdf, program } from '../samples.js';

const EXTENSION = fileURLToPath(new URL('../../extension', import.meta.url));

const test = base.extend({
  page: async ({}, use) => {
    // Playwright's own Chromium is required: Chrome and Edge removed side-loading flags.
    const context = await chromium.launchPersistentContext(await mkdtemp(path.join(tmpdir(), 'file-checker-')), {
      channel: 'chromium',
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const page = await context.newPage();
    await page.goto(`chrome-extension://${worker.url().split('/')[2]}/ui/page.html`);
    await use(page);
    await context.close();
  },
});

const file = (name, content) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(content) });

test('checks several files', async ({ page }) => {
  await page.locator('#files').setInputFiles([
    file('photo.jpg', jpeg()),
    file('trap.jpg', bytes(jpeg(), program())),
    file('locked.pdf', pdf('9 0 obj\n<< /Encrypt 8 0 R >>\nendobj\n')),
    file('empty.jpg', ''),
  ]);
  await expect(page.locator('.result')).toHaveText(['Nothing found', 'Dangerous', 'Not fully checked', 'Not fully checked']);
  await expect(page.locator('#results > li').nth(1)).toContainText('There is a program hidden inside this file. It starts at byte');
  await expect(page.locator('#results > li').nth(0)).toContainText("It can't prove a file is safe.");
  await expect(page.locator('#results > li').nth(1)).not.toContainText("It can't prove a file is safe.");
  const link = page.locator('#results a').first();
  await expect(link).toHaveAttribute('href', /^https:\/\/www\.virustotal\.com\/gui\/file\/[0-9a-f]{64}$/);
  await expect(link).toHaveAttribute('rel', 'noreferrer');
});

test('shows names as text', async ({ page }) => {
  await page.locator('#files').setInputFiles([file('<img src=x>.jpg', jpeg()), file('photo\u202egpj.exe', program())]);
  await expect(page.locator('#results h2')).toHaveText(['<img src=x>.jpg', 'photogpj.exe']);
  await expect(page.locator('#results img')).toHaveCount(0);
  await expect(page.locator('.result')).toHaveText(['Nothing found', 'Dangerous']);
});

test('accepts dropped files anywhere on the page', async ({ page }) => {
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['MZ'], 'invoice.pdf.exe'));
    return data;
  });
  await page.dispatchEvent('h1', 'drop', { dataTransfer: transfer });
  await expect(page.locator('.result')).toHaveText(['Dangerous']);
});

test('blocks network requests', async ({ page }) => {
  const blocked = await page.evaluate(
    () =>
      new Promise((resolve) => {
        addEventListener('securitypolicyviolation', (event) => resolve(event.effectiveDirective));
        fetch('https://example.com/').catch(() => {});
      }),
  );
  expect(blocked).toBe('connect-src');
});

test('stops a check that takes too long', async ({ page }) => {
  await page.clock.install();
  await page.evaluate(() => {
    window.Worker = class {
      postMessage() {
        this.onmessage({ data: { finding: { id: 'name-double', level: 'dangerous' } } });
      }
      terminate() {}
    };
  });
  await page.locator('#files').setInputFiles([file('slow.jpg', jpeg())]);
  await expect(page.locator('.result')).toHaveText(['Checking…']);
  await page.clock.runFor(31_000);
  await expect(page.locator('.result')).toHaveText(['Dangerous']);
  await expect(page.locator('#results')).toContainText('The check took too long and was stopped.');
});
```

- [ ] **Step 2: Install and run**

```bash
npm install
npx playwright install chromium
npm run test:e2e
```

Expected: 5 tests pass. The page already exists, so a failure here is a real bug: fix the page, not the test.

- [ ] **Step 3: Confirm the tests can fail**

Temporarily remove `connect-src 'none'; ` and change `default-src 'none'` to `default-src *` in `extension/manifest.json`, then run `npm run test:e2e`. Expected: "blocks network requests" fails. Restore the file and run it again. Expected: 5 tests pass.

- [ ] **Step 4: Add the CI workflow**

**`.github/workflows/ci.yml`**

```yaml
name: CI
on:
  push:
  pull_request:
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npm test
      - run: npx playwright install --with-deps chromium
      - run: npm run test:e2e
```

- [ ] **Step 5: Look at the page**

Load the `extension` folder in a browser and check one file with each result, in light and dark mode and at a narrow width. Drop a folder too. Expected: "Choose files, not a folder."

- [ ] **Step 6: Commit, only if the user has asked for commits**

```bash
git add playwright.config.js package-lock.json test/e2e .github
git commit -m "test: add browser tests and CI"
```

### Task 8: Measure false alarms and write the README

**Files:**
- Create: `test/real/run.js`, `README.md`, `LICENSE`

**Interfaces:**
- Consumes: `check` from Task 5
- Produces: `npm run test:real -- <folder> [folder...]`, which exits with 0 only if the target is met

- [ ] **Step 1: Write the measuring script**

**`test/real/run.js`**

```js
// Measures false alarms on ordinary files: npm run test:real -- <folder> [folder...]
// Only reads the files. Names are printed only for Dangerous and Suspicious results.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { check } from '../../extension/engine/check.js';

const folders = process.argv.slice(2);
if (folders.length === 0) {
  console.error('Usage: npm run test:real -- <folder> [folder...]');
  process.exit(1);
}

const counts = { dangerous: 0, suspicious: 0, unchecked: 0, nothing: 0 };
let slowest = 0;
for (const folder of folders) {
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:jpe?g|pdf)$/i.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    const bytes = new Uint8Array(await readFile(file));
    const start = performance.now();
    const { result, findings } = await check({ name: entry.name, bytes });
    slowest = Math.max(slowest, performance.now() - start);
    counts[result]++;
    if (result === 'dangerous' || result === 'suspicious') console.log(result, file, findings.map((f) => f.id).join(', '));
  }
}

const total = Object.values(counts).reduce((a, b) => a + b);
console.log({ total, ...counts, slowest: `${Math.round(slowest)} ms` });
const passed = total >= 200 && counts.dangerous === 0 && counts.suspicious / total <= 0.02;
console.log(passed ? 'PASS' : 'FAIL: needs at least 200 files, 0 Dangerous and at most 2% Suspicious');
process.exitCode = passed ? 0 : 1;
```

- [ ] **Step 2: Ask the user which folders to use**

It needs at least 200 ordinary JPGs and PDFs from varied sources, including phone photos and PDF forms. Never scan personal folders without asking. The files are only read, and nothing leaves the computer.

- [ ] **Step 3: Measure**

Run: `npm run test:real -- "<folder>"`

Expected: `PASS`, meaning at least 200 files, 0 Dangerous and at most 2% Suspicious.

If it fails, look at each reported file. For a false alarm, first add a unit test with a small sample that has the same structure, then fix the rule. Never loosen the target. Also look at the "unchecked" count: if many ordinary phone photos land there, find out which extra data they contain and tell the user.

- [ ] **Step 4: Write the README and license**

**`README.md`**

````markdown
# File Checker

A browser extension that tells you whether a file is pretending to be something else, or hiding a program or script inside.
Drop in a file and get a result with reasons in plain words.

It isn't an antivirus, and it never says a file is safe.

## Results

- **Dangerous:** strong evidence of a disguise or a hidden program
- **Suspicious:** something unusual that also has innocent explanations
- **Not fully checked:** nothing bad was found, but part of the file couldn't be checked
- **Nothing found:** every check for this file type ran and found nothing

## What it checks

- **Any file:** tricks in the name (`invoice.pdf.exe`), and programs named like documents or pictures
- **JPG:** programs, scripts and archives hidden after the picture, and scripts in its metadata
- **PDF:** risky actions, scripts, attached programs, and anything hidden before or after the document

## Privacy

Files are checked on your computer. The extension asks for no permissions, and its security policy blocks network requests.
The VirusTotal link sends the file's fingerprint only if you click it. The file isn't uploaded.

## Install (developer mode)

1. Download or clone this repository
2. Open `chrome://extensions` (Brave: `brave://extensions`, Edge: `edge://extensions`)
3. Turn on **Developer mode** and click **Load unpacked**
4. Choose the `extension` folder

## Limits

- It doesn't recognize known viruses. Keep your antivirus on.
- It can miss encrypted or deliberately scrambled content.
- It doesn't detect files that attack a flaw in a PDF reader or image viewer.
- A new trick that no rule covers can still get "Nothing found".

## Test it

Needs Node 22 or newer.

```
npm install
npx playwright install chromium
npm test
npm run test:e2e
npm run test:real -- <folder with ordinary JPGs and PDFs>
```
````

Add a "Measured results" section above "Limits" with the date and the exact numbers from Step 3. Copy `LICENSE` from `../phish-detector/LICENSE` and change "Phish Detector contributors" to "File Checker contributors".

- [ ] **Step 5: Run everything one last time**

```bash
npm test
npm run test:e2e
```

Expected: 31 unit tests and 5 browser tests pass.

- [ ] **Step 6: Commit, only if the user has asked for commits**

```bash
git add test/real README.md LICENSE
git commit -m "docs: add README and measured results"
```
