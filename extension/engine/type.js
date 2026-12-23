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
