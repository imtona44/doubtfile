import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import { pathToFileURL } from 'node:url'; import { writeFile } from 'node:fs/promises'; import path from 'node:path';
const [project, dir, mode, ...rest] = process.argv.slice(2);
const { chromium } = createRequire(project + '/package.json')('@playwright/test');
const browser = await chromium.launch({ channel: 'chromium' }); const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (e) => console.error('PAGE', e.message)); await page.goto(pathToFileURL(path.join(dir, 'promo.html')).href); await page.evaluate(() => window.ready.then(() => 1));
if (mode === 'stills') for (const t of rest) await writeFile(path.join(dir, process.env.OUT ?? 'still', `${(+t).toFixed(2).padStart(5, '0')}.jpg`), Buffer.from(await page.evaluate((n) => grab(n, 1, 'image/jpeg'), Math.round(t * 60)), 'base64'));
else { const [from, to, file] = rest; const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-qp', '0', '-preset', 'ultrafast', '-pix_fmt', 'yuv444p', '-threads', '1', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const start = Date.now(); for (let n = +from; n < +to; n++) { const b = Buffer.from(await page.evaluate((n) => grab(n, 8), n), 'base64'); if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r)); } ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log(file, to - from, 'frames', Math.round((Date.now() - start) / 1000) + 's'); }
await browser.close();
