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
