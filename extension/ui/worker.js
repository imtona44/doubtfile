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
