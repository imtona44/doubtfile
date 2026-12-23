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
