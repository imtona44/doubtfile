import { check } from '../engine/check.js';
import { checkName } from '../engine/name.js';

const MAX_SIZE = 200 * 1024 * 1024;

onmessage = async ({ data: { name, url, size } }) => {
  const report = (id, level) => postMessage({ finding: { id, level } });
  let bytes;
  try {
    if (size <= MAX_SIZE) bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  } catch {
    // Reported below.
  }
  if (!bytes) {
    checkName(name, report); // the name can still give it away
    if (size > MAX_SIZE) postMessage({ finding: { id: 'too-large', level: 'unchecked' } });
    else postMessage({ finding: { id: 'unreadable', level: 'unchecked' } });
    postMessage({ done: true });
    return;
  }
  const { sha256 } = await check({ name, bytes }, (finding) => postMessage({ finding }));
  postMessage({ done: true, sha256 });
};
