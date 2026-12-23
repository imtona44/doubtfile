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
