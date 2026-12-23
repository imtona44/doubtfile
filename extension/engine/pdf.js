import { find, findLast, latin1, startsWith } from './bytes.js';
import { checkLeftover, skipPadding } from './extras.js';
import { isDocument, isRunnable } from './name.js';
import { findWindowsProgram } from './programs.js';
import { identify, IMAGES, pdfHeader, PROGRAMS } from './type.js';

const MB = 1024 * 1024;
const LIMITS = { stream: 20 * MB, total: 100 * MB };
const RISKY = new Set(['Launch', 'JavaScript', 'JS', 'RichMedia', 'OpenAction', 'AA', 'EmbeddedFile']);
const NAME = /\/([^\s/<>[\](){}%]+)/g;

// "J#61vaScript" is another way to write "JavaScript".
const decodeName = (text) => text.replace(/#([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
const decodeNames = (text) => text.replace(NAME, decodeName);
const isSpace = (byte) => [0, 9, 10, 12, 13, 32].includes(byte);

// The stream's length, unless it is stored elsewhere in the file (NaN).
const lengthOf = (dictionary) => Number(/\/Length\s+(\d+)(?!\s+\d+\s+R)\b/.exec(dictionary)?.[1]);

// Splits the document into the text outside streams and the streams themselves.
function split(bytes, start, end) {
  const text = [];
  const streams = [];
  let damaged = false;
  let from = start;
  let at = find(bytes, 'stream', from);
  while (at !== -1 && at < end) {
    let before = at - 1;
    while (before > from && isSpace(bytes[before])) before--;
    const data = at + 6 + (startsWith(bytes, '\r\n', at + 6) ? 2 : 1);
    const opens = startsWith(bytes, '>>', before - 1) && (bytes[at + 6] === 10 || bytes[at + 6] === 13);
    if (!opens) {
      at = find(bytes, 'stream', at + 6);
      continue;
    }
    const close = find(bytes, 'endstream', data);
    if (close === -1) {
      damaged = true;
      break;
    }
    const outside = latin1(bytes.subarray(from, at));
    text.push(outside);
    const object = outside.lastIndexOf(' obj');
    const dictionary = decodeNames(outside.slice(object + 1));
    // An uncompressed attached PDF has its own "endstream", so the length can reach further.
    const stop = data + lengthOf(dictionary);
    const longer = stop > close && [0, 1, 2].some((gap) => startsWith(bytes, 'endstream', stop + gap));
    streams.push({
      number: /(\d+)\s+\d+$/.exec(outside.slice(Math.max(0, object - 30), Math.max(0, object)))?.[1],
      dictionary,
      data: bytes.subarray(data, close),
      whole: bytes.subarray(data, longer ? stop : close),
    });
    from = close + 9;
    at = find(bytes, 'stream', from);
  }
  text.push(latin1(bytes.subarray(from, end)));
  return { text: text.join('\n'), streams, damaged };
}

function filters(dictionary) {
  const value = /\/Filter\s*(\[[^\]]*\]|\/[^\s/<>[\](){}%]+|\d+\s+\d+\s+R)/.exec(dictionary)?.[1];
  if (!value) return [];
  return value.match(/[A-Za-z0-9]+/g) ?? [];
}

async function inflate(data, limit) {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

// Returns null when the stream can't be read or is over the limit.
async function decode({ dictionary, data }, budget) {
  const used = filters(dictionary);
  if (used.length === 0) return data;
  if (used.length > 1 || used[0] !== 'FlateDecode' || /\/Predictor\s+(?!1\b)\d/.test(dictionary)) return null;
  // The line break before "endstream" isn't part of the data, but some files leave it out.
  const length = lengthOf(dictionary);
  const lineBreak = startsWith(data, '\r\n', data.length - 2) ? 2 : 1;
  for (const size of new Set([length, data.length - lineBreak, data.length])) {
    if (!(size > 0 && size <= data.length)) continue;
    try {
      const out = await inflate(data.subarray(0, size), Math.min(LIMITS.stream, budget.left));
      if (out) budget.left -= out.length;
      return out;
    } catch {
      // Try the next possible length.
    }
  }
  return null;
}

// A string is (text) or <hex>. Text may contain one level of unescaped parentheses.
const STRING = String.raw`(?:\(((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*)\)|<([0-9a-fA-F\s]+)>)`;

function decodeString([, plain, hex]) {
  const text =
    hex === undefined
      ? plain.replace(/\\(?:([0-7]{1,3})|\r?\n|([\s\S]))/g, (_, octal, char) => (octal ? String.fromCharCode(parseInt(octal, 8)) : (char ?? '')))
      : hex.replace(/\s/g, '').replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16)));
  return text.replace(/^(?:þÿ|\xfe\xff)/, '').replaceAll('\0', ''); // often stored as UTF-16
}

const strings = (text, key = '') => [...text.matchAll(new RegExp(key + STRING, 'g'))].map(decodeString);
const fileNames = (text) => strings(text, String.raw`\/U?F\s*`);

const COMMAND = /^(?:.*[\\/])?(?:cmd|command|powershell|pwsh|mshta|wscript|cscript|rundll32|regsvr32|bash|sh)$/i;
const SOURCE_CODE = /\.(?:asm|c|cc|cpp|h|hpp|cs|java|md|log)$/i;

// Decides what a PDF's /Launch actions open: 'program', 'file' (an ordinary file) or 'unknown'.
// It looks at every string, because the real target can be stored apart from the action.
function launchTarget(text) {
  if (/\/(?:Win|Mac|Unix)\b/.test(text)) return 'program';
  const shown = text.replace(new RegExp(String.raw`\/(?:URI|Title|Contents|Alt|ActualText)\s*` + STRING, 'g'), '');
  if (strings(shown).some((value) => isRunnable(value) || COMMAND.test(value))) return 'program';
  const names = fileNames(text);
  const ordinary = (name) => (isDocument(name) || SOURCE_CODE.test(name)) && !/^[\\/]{2}|:\/\//.test(name);
  return names.length > 0 && names.every(ordinary) ? 'file' : 'unknown';
}

// Features that attacks rely on. Building text from codes is only suspicious when it is also run.
const RISKY_SCRIPT = /\b(?:getIcon|collectEmailInfo|newPlayer|customDictionaryOpen)\s*\(/;
const isRiskyScript = (code) => RISKY_SCRIPT.test(code) || (/\beval\s*\(/.test(code) && /\b(?:unescape|fromCharCode)\b/.test(code));

export async function checkPdf(bytes, header, add, budget = { left: LIMITS.total }) {
  const before = skipPadding(bytes, 0);
  if (before < header) checkLeftover(bytes.subarray(before, header), add);

  const lastEof = findLast(bytes, '%%EOF');
  const end = lastEof > header ? lastEof + 5 : bytes.length;
  if (end < bytes.length) checkLeftover(bytes.subarray(skipPadding(bytes, end)), add);

  const { text: outside, streams, damaged } = split(bytes, header, end);
  if (damaged || lastEof <= header) add('damaged', 'unchecked');

  let text = outside;
  let unreadable = false;
  for (const stream of streams.filter((s) => /\/ObjStm\b/.test(s.dictionary))) {
    const out = await decode(stream, budget);
    if (out) text += '\n' + latin1(out);
    else unreadable = true;
  }

  const names = new Set();
  for (const [, raw] of text.matchAll(NAME)) {
    const name = decodeName(raw);
    names.add(name);
    if (raw !== name && RISKY.has(name)) add('pdf-disguised-name', 'suspicious');
  }
  text = decodeNames(text);

  if (names.has('Launch')) {
    const target = launchTarget(text);
    if (target === 'file') add('pdf-file-link', 'note');
    else if (target === 'program' && (names.has('OpenAction') || names.has('AA'))) add('pdf-launch-auto', 'dangerous');
    else add('pdf-launch', 'suspicious');
  }

  const hasScript = names.has('JavaScript') || names.has('JS');
  const code = [];
  if (hasScript) {
    code.push(...strings(text, String.raw`\/JS\s*`));
    for (const [, number] of text.matchAll(/\/JS\s+(\d+)\s+\d+\s+R/g)) {
      const stream = streams.find((s) => s.number === number);
      const out = stream && (await decode(stream, budget));
      if (out) code.push(latin1(out).replaceAll('\0', ''));
      else unreadable = true;
    }
  }
  if (names.has('RichMedia')) add('pdf-media', 'note');

  // An attachment is marked as one, or an /EF entry points to it.
  const attached = new Set([...text.matchAll(/\/EF\s*<<([^>]*)>>/g)].flatMap(([, entry]) => [...entry.matchAll(/(\d+)\s+\d+\s+R/g)].map((m) => m[1])));
  const attachments = streams.filter((s) => /\/EmbeddedFile\b/.test(s.dictionary) || attached.has(s.number));
  // False when a script could open something other than a PDF or picture.
  let safeToOpen = !unreadable && (attachments.length > 0 || !names.has('EF'));
  if (attachments.length > 0) {
    let program = fileNames(text).some((name) => !name.includes('://') && isRunnable(name));
    for (const { dictionary, whole } of attachments) {
      const out = await decode({ dictionary, data: whole }, budget);
      const type = out && identify(out);
      if (!out) unreadable = true;
      else if (PROGRAMS.has(type) || findWindowsProgram(out) > 0) program = true;
      else if (type === 'pdf') await checkPdf(out, pdfHeader(out), add, budget);
      if (type !== 'pdf' && !IMAGES.has(type)) safeToOpen = false;
    }
    add(program ? 'pdf-attached-program' : 'pdf-attachment', program ? 'dangerous' : 'note');
  }

  if (hasScript) {
    const risky = code.some((script) => isRiskyScript(script) || (!safeToOpen && /\bexportDataObject\s*\(/.test(script)));
    add(risky ? 'pdf-script-risky' : 'pdf-script', risky ? 'suspicious' : 'note');
  }

  if (names.has('Encrypt')) add('pdf-encrypted', 'unchecked');
  else if (unreadable) add('pdf-unreadable', 'unchecked');
}
