import { chromium, expect, test as base } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bytes, jpeg, pdf, program } from '../samples.js';

const EXTENSION = fileURLToPath(new URL('../../extension', import.meta.url));

const test = base.extend({
  page: async ({}, use) => {
    // Playwright's own Chromium is required: Chrome and Edge removed side-loading flags.
    const context = await chromium.launchPersistentContext(await mkdtemp(path.join(tmpdir(), 'file-checker-')), {
      channel: 'chromium',
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const page = await context.newPage();
    await page.goto(`chrome-extension://${worker.url().split('/')[2]}/ui/page.html`);
    await use(page);
    await context.close();
  },
});

const file = (name, content) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(content) });

test('checks several files', async ({ page }) => {
  await page.locator('#files').setInputFiles([
    file('photo.jpg', jpeg()),
    file('trap.jpg', bytes(jpeg(), program())),
    file('locked.pdf', pdf('9 0 obj\n<< /Encrypt 8 0 R >>\nendobj\n')),
    file('empty.jpg', ''),
  ]);
  await expect(page.locator('.result')).toHaveText(['Nothing found', 'Dangerous', 'Not fully checked', 'Not fully checked']);
  await expect(page.locator('#results > li').nth(1)).toContainText('There is a program hidden inside this file. It starts at byte');
  await expect(page.locator('#results > li').nth(0)).toContainText("It can't prove a file is safe.");
  await expect(page.locator('#results > li').nth(1)).not.toContainText("It can't prove a file is safe.");
  const link = page.locator('#results a').first();
  await expect(link).toHaveAttribute('href', /^https:\/\/www\.virustotal\.com\/gui\/file\/[0-9a-f]{64}$/);
  await expect(link).toHaveAttribute('rel', 'noreferrer');
});

test('shows names as text', async ({ page }) => {
  await page.locator('#files').setInputFiles([file('<img src=x>.jpg', jpeg()), file('photo\u202egpj.exe', program())]);
  await expect(page.locator('#results h2')).toHaveText(['<img src=x>.jpg', 'photogpj.exe']);
  await expect(page.locator('#results img')).toHaveCount(0);
  await expect(page.locator('.result')).toHaveText(['Nothing found', 'Dangerous']);
});

test('accepts dropped files anywhere on the page', async ({ page }) => {
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['MZ'], 'invoice.pdf.exe'));
    return data;
  });
  await page.dispatchEvent('h1', 'drop', { dataTransfer: transfer });
  await expect(page.locator('.result')).toHaveText(['Dangerous']);
});

test('blocks network requests', async ({ page }) => {
  const blocked = await page.evaluate(
    () =>
      new Promise((resolve) => {
        addEventListener('securitypolicyviolation', (event) => resolve(event.effectiveDirective));
        fetch('https://example.com/').catch(() => {});
      }),
  );
  expect(blocked).toBe('connect-src');
});

test('stops a check that takes too long', async ({ page }) => {
  await page.clock.install();
  await page.evaluate(() => {
    window.Worker = class {
      postMessage() {
        this.onmessage({ data: { finding: { id: 'name-double', level: 'dangerous' } } });
      }
      terminate() {}
    };
  });
  await page.locator('#files').setInputFiles([file('slow.jpg', jpeg())]);
  await expect(page.locator('.result')).toHaveText(['Checking…']);
  await page.clock.runFor(31_000);
  await expect(page.locator('.result')).toHaveText(['Dangerous']);
  await expect(page.locator('#results')).toContainText('The check took too long and was stopped.');
});
