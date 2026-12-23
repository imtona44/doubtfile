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
