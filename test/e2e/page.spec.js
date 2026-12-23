import { chromium, expect, test as base } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bytes, jpeg, pdf, program } from '../samples.js';

const EXTENSION = fileURLToPath(new URL('../../extension', import.meta.url));

const test = base.extend({
  app: async ({}, use) => {
    const folder = await mkdtemp(path.join(tmpdir(), 'doubtfile-'));
    // Playwright's own Chromium is required: Chrome and Edge removed side-loading flags.
    const context = await chromium.launchPersistentContext(path.join(folder, 'profile'), {
      channel: 'chromium',
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const address = `chrome-extension://${worker.url().split('/')[2]}/ui/`;
    // Installing opens the page.
    await expect.poll(() => context.pages().some((tab) => tab.url() === `${address}page.html`)).toBe(true);
    const page = context.pages().find((tab) => tab.url() === `${address}page.html`);
    const downloads = path.join(folder, 'downloads');
    await (await context.newCDPSession(page)).send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });

    // Downloads a file from a real local website.
    const files = new Map();
    const server = createServer((request, response) => {
      const file = files.get(request.url);
      if (!file) return response.end('<!doctype html>');
      response.setHeader('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`);
      response.end(file.content);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const site = await context.newPage();
    await site.goto(`http://127.0.0.1:${server.address().port}/`);
    const save = async (name, content) => {
      const url = `/${files.size + 1}`;
      files.set(url, { name, content });
      await site.evaluate((href) => Object.assign(document.createElement('a'), { href }).click(), url);
    };
    const download = async (name, content) => {
      await save(name, content);
      await expect(page.locator('#results > li')).toHaveCount(files.size);
      return page.locator('#results > li').first();
    };
    await use({ context, worker, page, downloads, address, save, download });
    await context.close();
    server.close();
  },
});

const badge = (worker) => worker.evaluate(() => chrome.action.getBadgeText({}));
const warnings = (worker) => worker.evaluate(async () => Object.keys(await chrome.notifications.getAll()).length);

test('warns about a dangerous download', async ({ app: { worker, page, downloads, download } }) => {
  const item = await download('holiday #1 100%.jpg', bytes(jpeg(), program()));
  await expect(item.locator('.result')).toHaveText('Dangerous');
  await expect(item).toContainText('There is a program hidden inside this file. It starts at byte');
  await expect(item).not.toContainText("It can't prove a file is safe.");
  await expect.poll(() => warnings(worker)).toBe(1);

  const file = path.join(downloads, 'holiday #1 100%.jpg');
  expect(existsSync(file)).toBe(true);
  page.once('dialog', (dialog) => dialog.dismiss());
  await item.getByRole('button', { name: 'Delete this file' }).click();
  expect(existsSync(file)).toBe(true);
  page.once('dialog', (dialog) => dialog.accept());
  await item.getByRole('button', { name: 'Delete this file' }).click();
  await expect(item).toContainText('Deleted from your computer.');
  expect(existsSync(file)).toBe(false);
});

test('stays quiet about ordinary downloads', async ({ app: { worker, download } }) => {
  const photo = await download('photo.jpg', jpeg());
  await expect(photo.locator('.result')).toHaveText('Nothing found');
  await expect(photo).toContainText("It can't prove a file is safe.");
  await expect(photo.locator('a')).toHaveAttribute('href', /^https:\/\/www\.virustotal\.com\/gui\/file\/[0-9a-f]{64}$/);
  await expect(photo.locator('a')).toHaveAttribute('rel', 'noreferrer');
  await expect((await download('locked.pdf', pdf('9 0 obj\n<< /Encrypt 8 0 R >>\nendobj\n'))).locator('.result')).toHaveText('Not fully checked');
  await expect((await download('notes.txt', 'hello')).locator('.result')).toHaveText('Not fully checked');
  expect(await warnings(worker)).toBe(0);
  expect(await badge(worker)).toBe('');
});

test('works while its page is closed and its background worker is asleep', async ({ app: { context, page, address, save, download } }) => {
  await download('first.jpg', jpeg());
  await expect(page.locator('.result')).toHaveText('Nothing found');
  const session = await context.newCDPSession(page);
  await session.send('ServiceWorker.enable');
  await session.send('ServiceWorker.stopAllWorkers');
  await page.goto('about:blank');
  await save('invoice.pdf.exe', program());
  await page.goto(`${address}page.css`); // part of the extension, but it doesn't clear the badge
  await expect.poll(() => page.evaluate(() => chrome.action.getBadgeText({})), { timeout: 20_000 }).toBe('!');
  await page.goto(`${address}page.html`);
  await expect(page.locator('.result')).toHaveText(['Dangerous', 'Nothing found']);
  expect(await page.evaluate(async () => Object.keys(await chrome.notifications.getAll()).length)).toBe(1);
  await expect.poll(() => page.evaluate(() => chrome.action.getBadgeText({}))).toBe('');
});

test('keeps the mark on the icon until the page is seen', async ({ app: { worker, page, download } }) => {
  const see = (state) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await see('hidden');
  const item = await download('invoice.pdf.exe', program());
  await expect(item.locator('.result')).toHaveText('Dangerous');
  expect(await badge(worker)).toBe('!');
  await see('visible');
  await expect.poll(() => badge(worker)).toBe('');
});

test('still checks the name of a file it cannot read', async ({ app: { worker, page } }) => {
  await page.evaluate(() => chrome.offscreen.createDocument({ url: 'ui/offscreen.html', reasons: ['WORKERS'], justification: 'test' }));
  await worker.evaluate(async () => {
    await chrome.storage.session.set({ 7: { id: 7, name: '<img src=x>.pdf.exe', time: 1 } });
    await chrome.runtime.sendMessage({ check: { id: 7, name: '<img src=x>.pdf.exe', url: 'file:///C:/missing/file', size: 5 } });
  });
  await expect(page.locator('.result')).toHaveText('Dangerous');
  await expect(page.locator('#results')).toContainText("This file couldn't be read.");
  await expect(page.locator('#results h3')).toHaveText('<img src=x>.pdf.exe');
  await expect(page.locator('#results img')).toHaveCount(0);
});

test('explains the setting it needs', async ({ app: { page } }) => {
  await expect(page.locator('#setup')).toBeHidden();
  await page.addInitScript(() => (chrome.extension.isAllowedFileSchemeAccess = async () => false));
  await page.reload();
  await expect(page.locator('#setup')).toContainText('Allow access to file URLs');
});

test('blocks network requests', async ({ app: { page } }) => {
  const blocked = await page.evaluate(
    () =>
      new Promise((resolve) => {
        addEventListener('securitypolicyviolation', (event) => resolve(event.effectiveDirective));
        fetch('https://example.com/').catch(() => {});
      }),
  );
  expect(blocked).toBe('connect-src');
});

test('stops a check that takes too long', async ({ app: { context, worker, page, address } }) => {
  const checker = await context.newPage();
  await checker.clock.install();
  await checker.addInitScript(() => {
    window.Worker = class {
      postMessage() {
        this.onmessage({ data: { finding: { id: 'name-double', level: 'dangerous' } } });
      }
      terminate() {}
    };
  });
  await checker.goto(`${address}offscreen.html`);
  await worker.evaluate(async () => {
    await chrome.storage.session.set({ 7: { id: 7, name: 'slow.jpg', time: 1 } });
    await chrome.runtime.sendMessage({ check: { id: 7, name: 'slow.jpg', url: '', size: 5 } });
  });
  await expect(page.locator('.result')).toHaveText('Checking…');
  await checker.clock.runFor(31_000);
  await expect(page.locator('.result')).toHaveText('Dangerous');
  await expect(page.locator('#results')).toContainText('The check took too long and was stopped.');
});
