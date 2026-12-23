import { resultOf } from '../engine/check.js';
import { MESSAGES, RESULTS } from './messages.js';

const MAX_SIZE = 200 * 1024 * 1024;
const TIME_LIMIT = 30_000;
const DIRECTION = /[\u202a-\u202e\u2066-\u2069]/g;
const $ = (id) => document.getElementById(id);

function element(tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

// Never rejects. A check that fails or is stopped keeps whatever it already found.
function run(file) {
  return new Promise((resolve) => {
    const findings = [];
    if (file.size > MAX_SIZE) return resolve({ findings: [{ id: 'too-large', level: 'unchecked' }] });
    const worker = new Worker('worker.js', { type: 'module' });
    const finish = (problem, sha256) => {
      clearTimeout(timer);
      worker.terminate();
      if (problem) findings.push({ id: problem, level: 'unchecked' });
      resolve({ findings, sha256 });
    };
    const timer = setTimeout(() => finish('timed-out'), TIME_LIMIT);
    worker.onerror = () => finish('check-failed');
    worker.onmessage = ({ data }) => (data.done ? finish(null, data.sha256) : findings.push(data.finding));
    worker.postMessage(file);
  });
}

function show(item, { findings, sha256 }) {
  const result = resultOf(findings);
  item.querySelector('.result').replaceWith(element('p', RESULTS[result], `result ${result}`));
  const reasons = document.createElement('ul');
  for (const { id, offset } of findings) {
    reasons.append(element('li', MESSAGES[id] + (offset === undefined ? '' : ` It starts at byte ${offset.toLocaleString()}.`)));
  }
  if (findings.length > 0) item.append(reasons);
  if (result !== 'dangerous') {
    item.append(element('p', "This checks for disguises and hidden content. It can't prove a file is safe.", 'small'));
  }
  if (sha256) {
    const link = element('a', "Look up this file's fingerprint on VirusTotal");
    link.href = `https://www.virustotal.com/gui/file/${sha256}`;
    link.target = '_blank';
    link.rel = 'noreferrer';
    const line = element('p', '', 'small');
    line.append(link, ". The file isn't uploaded.");
    item.append(line);
  }
}

let queue = Promise.resolve();
function add(files) {
  $('message').textContent = '';
  for (const file of files) {
    const item = document.createElement('li');
    const title = document.createElement('h2');
    // Shown without direction characters, so the name can't mislead here too.
    title.append(element('bdi', file.name.replace(DIRECTION, '')));
    item.append(title, element('p', 'Checking…', 'result'));
    $('results').append(item);
    queue = queue.then(async () => show(item, await run(file)));
  }
}

$('files').addEventListener('change', (event) => {
  add([...event.target.files]);
  event.target.value = '';
});

// The whole page accepts drops, because a missed drop would make Chrome open the file.
addEventListener('dragover', (event) => {
  event.preventDefault();
  document.body.classList.add('dragging');
});
addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) document.body.classList.remove('dragging');
});
addEventListener('drop', (event) => {
  event.preventDefault();
  document.body.classList.remove('dragging');
  const items = [...event.dataTransfer.items].filter((item) => item.kind === 'file');
  const folder = items.some((item) => item.webkitGetAsEntry()?.isDirectory);
  add(items.filter((item) => !item.webkitGetAsEntry()?.isDirectory).map((item) => item.getAsFile()).filter(Boolean));
  if (folder) $('message').textContent = 'Choose files, not a folder.';
});
