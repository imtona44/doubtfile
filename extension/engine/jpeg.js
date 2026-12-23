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
