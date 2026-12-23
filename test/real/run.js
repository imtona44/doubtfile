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
const passed = total >= 200 && counts.dangerous + counts.suspicious === 0;
console.log(passed ? 'PASS' : 'FAIL: needs at least 200 files, with none Dangerous or Suspicious');
process.exitCode = passed ? 0 : 1;
