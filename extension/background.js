import { resultOf } from './engine/check.js';
import { fileName, fileUrl } from './file-url.js';
import { MESSAGES, RESULTS } from './ui/messages.js';

const PAGE = chrome.runtime.getURL('ui/page.html');
const DIRECTION = /[\u202a-\u202e\u2066-\u2069]/g;
const COLORS = { dangerous: '#b3261e', suspicious: '#8a5000' };

async function openPage() {
  const [open] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [PAGE] });
  if (!open) return chrome.tabs.create({ url: PAGE });
  await chrome.tabs.update(open.tabId, { active: true });
  await chrome.windows.update(open.windowId, { focused: true });
}

// A service worker can't start the worker that does the check, so a hidden page does it.
let creating;
async function openChecker() {
  const [open] = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (open) return;
  creating ??= chrome.offscreen
    .createDocument({ url: 'ui/offscreen.html', reasons: ['WORKERS'], justification: 'Checks downloaded files in a worker that can be stopped.' })
    .finally(() => (creating = undefined));
  await creating;
}

async function checkDownload(id) {
  const [item] = await chrome.downloads.search({ id });
  if (!item) return;
  const name = fileName(item.filename);
  // Shown without direction characters, so the name can't mislead here too.
  await chrome.storage.session.set({ [id]: { id, name: name.replace(DIRECTION, ''), time: Date.now() } });
  await openChecker();
  await chrome.runtime.sendMessage({ check: { id, name, url: fileUrl(item.filename), size: item.fileSize } });
}

async function warn(result, { id, name }, findings) {
  await chrome.action.setBadgeBackgroundColor({ color: COLORS[result] });
  await chrome.action.setBadgeText({ text: '!' });
  await chrome.notifications.create(String(id), {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
    title: `${RESULTS[result]}: ${name}`,
    message: `${MESSAGES[findings.find((f) => f.level === result).id]} Don't open it. Click to see details.`,
    requireInteraction: true,
  });
}

async function finish({ id, findings, sha256 }) {
  const { [id]: entry } = await chrome.storage.session.get(String(id));
  const result = resultOf(findings);
  try {
    if (COLORS[result]) await warn(result, entry, findings);
  } finally {
    // Saved last, because an open page clears the "!" when it shows the result.
    await chrome.storage.session.set({ [id]: { ...entry, findings, sha256 } });
  }
}

chrome.downloads.onChanged.addListener(({ id, state }) => {
  if (state?.current === 'complete') return checkDownload(id);
});
chrome.runtime.onMessage.addListener(({ checked }) => {
  if (checked) finish(checked);
});
chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  openPage();
});
chrome.action.onClicked.addListener(openPage);
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') openPage();
});
