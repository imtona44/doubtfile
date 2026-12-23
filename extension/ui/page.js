import { resultOf } from '../engine/check.js';
import { MESSAGES, RESULTS } from './messages.js';

const $ = (id) => document.getElementById(id);

function element(tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

function deleteButton({ id, name }) {
  const button = element('button', 'Delete this file');
  button.type = 'button';
  button.addEventListener('click', async () => {
    if (!confirm(`Permanently delete "${name}" from your computer?`)) return;
    try {
      await chrome.downloads.removeFile(id);
      const { [id]: entry } = await chrome.storage.session.get(String(id));
      await chrome.storage.session.set({ [id]: { ...entry, deleted: true } });
    } catch {
      button.replaceWith(element('p', "It couldn't be deleted. It may have been moved or deleted already.", 'small'));
    }
  });
  return button;
}

function show(entry) {
  const { name, findings, sha256, deleted } = entry;
  const item = document.createElement('li');
  const title = document.createElement('h3');
  title.append(element('bdi', name));
  item.append(title);
  if (!findings) {
    item.append(element('p', 'Checking…', 'result'));
    return item;
  }
  const result = resultOf(findings);
  item.append(element('p', RESULTS[result], `result ${result}`));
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
  if (deleted) item.append(element('p', 'Deleted from your computer.', 'small'));
  else if (result === 'dangerous' || result === 'suspicious') item.append(deleteButton(entry));
  return item;
}

async function render() {
  const entries = Object.values(await chrome.storage.session.get()).sort((a, b) => b.time - a.time);
  $('empty').hidden = entries.length > 0;
  $('results').replaceChildren(...entries.map(show));
  clearBadge();
}

// A tab in the background hasn't been seen, so it leaves the "!" on the icon.
function clearBadge() {
  if (document.visibilityState === 'visible') chrome.action.setBadgeText({ text: '' });
}

$('settings').addEventListener('click', () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` }));
$('setup').hidden = await chrome.extension.isAllowedFileSchemeAccess();
document.addEventListener('visibilitychange', clearBadge);
chrome.storage.session.onChanged.addListener(render);
await render();
