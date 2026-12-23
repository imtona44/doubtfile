const TIME_LIMIT = 30_000;

// Never rejects. A check that fails or is stopped keeps whatever it already found.
function run(file) {
  return new Promise((resolve) => {
    const findings = [];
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

// One file at a time, so several large downloads can't use up the memory.
let queue = Promise.resolve();
chrome.runtime.onMessage.addListener(({ check: file }) => {
  if (file) queue = queue.then(async () => chrome.runtime.sendMessage({ checked: { id: file.id, ...(await run(file)) } })).catch(console.error);
});
