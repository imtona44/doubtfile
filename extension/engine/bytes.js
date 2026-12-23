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
