// End-to-end tests of the built app (dist/) in headless Chromium. Run: npm run e2e
// Needs a Chromium: CHROME=/path/to/chrome npm run e2e (or a Playwright browser install).
// The folder picker is simulated: it returns a real File System Access folder from the test browser's
// private origin storage, standing in for the user's folder. Permission is simulated as on a real
// visit: "prompt" after a reload until Continue is pressed.
// SHOTS=/some/dir saves screenshots. E2E_URL tests a deployed copy (the update test is then skipped).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cpSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const BASE = '/mill-management-software/';
const SAMPLE = readFileSync(join(repo, 'samples/2026-11.csv'), 'utf8');
const SHOTS = process.env.SHOTS;
const pad = (n) => String(n).padStart(2, '0');
const d = new Date();
const TODAY = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MONTH = TODAY.slice(0, 7);

// Serve a copy of dist/ under BASE, so the update test can change its version.
const root = mkdtempSync(join(tmpdir(), 'mill-e2e-'));
cpSync(join(repo, 'dist'), root, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith(BASE)) { res.writeHead(404).end(); return; }
  path = path.slice(BASE.length) || 'index.html';
  const file = join(root, path);
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(readFileSync(file));
  } catch { res.writeHead(404).end(); }
});
let browser, URL_;

before(async () => {
  if (process.env.E2E_URL) URL_ = process.env.E2E_URL;
  else {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    URL_ = `http://127.0.0.1:${server.address().port}${BASE}`;
  }
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
});
after(async () => { await browser?.close(); if (server.listening) server.close(); rmSync(root, { recursive: true, force: true }); });

async function open(files = { '2026-11.csv': SAMPLE }) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  await ctx.addInitScript((files) => {
    const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Mill data', { create: true });
    window.showDirectoryPicker = async () => {
      if (!localStorage.getItem('e2e.seeded')) {
        const dir = await folder();
        for (const [name, text] of Object.entries(files)) {
          const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
          await w.write(text); await w.close();
        }
        localStorage.setItem('e2e.seeded', '1');
      }
      return folder();
    };
    // As on a real visit: permission must be asked again after a reload (one click: Continue).
    let granted = false;
    FileSystemHandle.prototype.queryPermission = async function () { return granted || !localStorage.getItem('e2e.seeded') ? 'granted' : 'prompt'; };
    FileSystemHandle.prototype.requestPermission = async function () { granted = true; return 'granted'; };
    const sub = async (path) => { let dir = await folder(); for (const p of path.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(p); return dir; };
    window.__read = async (path) => {
      const parts = path.split('/');
      const f = await (await (await sub(parts.slice(0, -1).join('/'))).getFileHandle(parts.at(-1))).getFile();
      return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await f.arrayBuffer());
    };
    window.__list = async (path) => {
      const dir = await sub(path).catch(() => null);
      if (!dir) return [];
      const names = [];
      for await (const e of dir.values()) names.push(e.name);
      return names.sort();
    };
  }, files);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  await page.goto(URL_);
  return { ctx, page };
}
const read = (page, path) => page.evaluate((p) => window.__read(p), path);
const list = (page, path) => page.evaluate((p) => window.__list(p), path);
const shot = (page, name) => SHOTS && page.screenshot({ path: join(SHOTS, name), fullPage: false });

async function addWheat(page, bags, kg, rate) {
  const f = page.getByRole('form', { name: 'Wheat bought' });
  await f.getByLabel(/^Bags/).fill(bags);
  await f.getByLabel(/^Weight/).fill(kg);
  await f.getByLabel('Rate (₹ per kg)').fill(rate);
  await f.getByRole('button', { name: /save wheat bought/i }).click();
  await page.getByText('Saved', { exact: true }).first().waitFor();
}

test('open folder, add, edit (confirm), undo, restore a backup, change log, reload resumes', async () => {
  const { ctx, page } = await open();
  await page.getByRole('button', { name: 'Open folder' }).click();
  await page.getByRole('heading', { name: 'Today' }).waitFor();
  assert.match(await page.getByTestId('app-version').textContent(), /^v\d+\.\d+\.\d+$/);

  // Add: the month file is written in the desktop format, a backup and a log line are made.
  await addWheat(page, '10', '500', '25');
  const csv = await read(page, `${MONTH}.csv`);
  assert.ok(csv.startsWith('\uFEFFid,date,type,'), 'BOM + header');
  assert.ok(csv.includes('\r\n') && !/[^\r]\n/.test(csv), 'CRLF only');
  assert.match(csv, new RegExp(`,${TODAY},WHEAT_IN,,10,500,25,12500,`));
  assert.equal((await list(page, 'backups')).length, 1);
  assert.ok((await list(page, '')).includes('log.csv'));
  assert.ok(!(await list(page, '')).some((n) => n.endsWith('.tmp')));

  // Edit from the day drawer: shows what will change, saves only after Yes.
  await page.getByRole('button', { name: `View ${TODAY}` }).click();
  await page.getByTestId('day-wheat').getByRole('button', { name: 'Edit entry' }).click();
  const f = page.getByRole('form', { name: 'Wheat bought' });
  await f.getByLabel(/^Bags/).fill('12');
  await f.getByRole('button', { name: 'Save changes' }).click();
  const changes = page.getByTestId('change-list');
  await changes.waitFor();
  assert.match(await changes.textContent(), /Bags10\s*12/);
  await page.getByRole('button', { name: 'Yes, save changes' }).click();
  await page.getByText('Changes saved').waitFor();
  assert.match(await read(page, `${MONTH}.csv`), /,WHEAT_IN,,12,500,/);

  // Undo puts the 10 back.
  const undo = page.getByRole('button', { name: /^Undo/ });
  assert.match(await undo.getAttribute('title'), /^Undo: edit Wheat bought/);
  await undo.click();
  await page.getByText('Undone').waitFor();
  assert.match(await read(page, `${MONTH}.csv`), /,WHEAT_IN,,10,500,/);

  // Settings: backups and the change log; restore the month as it was before the first entry.
  await page.getByRole('tab', { name: 'Settings' }).click();
  const log = page.getByTestId('change-log');
  await log.waitFor();
  const logText = await log.textContent();
  for (const s of ['Added', 'Edited', 'Undo', 'Bags: 10 → 12', 'Bags: 12 → 10']) assert.ok(logText.includes(s), s);
  await shot(page, 'settings.png');
  const rows = page.getByTestId('backups').locator('tbody tr');
  assert.equal(await rows.count(), 3);
  await rows.filter({ hasText: 'Before adding' }).getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('button', { name: 'Yes, put it back' }).click();
  await page.locator('.mantine-Notification-title', { hasText: 'Restored' }).waitFor();
  assert.ok(!(await read(page, `${MONTH}.csv`)).includes('WHEAT_IN'), 'month back to empty');
  assert.equal((await list(page, 'backups')).length, 4, 'the restore backed up the month first');

  // Reload: one click on Continue resumes the same folder, with the old sample month there.
  await page.reload();
  await page.getByRole('button', { name: 'Continue with Mill data' }).click();
  await page.getByRole('heading', { name: 'Today' }).waitFor();
  await page.getByRole('tab', { name: 'History' }).click();
  await page.getByText('Month summary').waitFor();
  assert.ok((await page.locator('body').textContent()).includes('2026-11'));
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('delete asks first and can be undone; screenshot of the Entries page', async () => {
  const { ctx, page } = await open();
  await page.getByRole('button', { name: 'Open folder' }).click();
  await addWheat(page, '20', '1000', '25.5');
  const p = page.getByRole('form', { name: 'Production' });
  await page.getByRole('tab', { name: /production/i }).click();
  await p.getByLabel(/^Wheat processed \(bags\)/).fill('8');
  await p.getByLabel(/^Wheat processed \(kg\)/).fill('400');
  await p.getByLabel(/^Atta/).fill('320');
  await p.getByLabel(/^Chokar/).fill('60');
  await p.getByRole('button', { name: /save/i }).click();
  await page.getByText('Saved', { exact: true }).first().waitFor();
  await page.getByRole('tab', { name: /wheat bought/i }).click();
  await page.waitForFunction(() => !document.querySelector('.mantine-Notification-root'), null, { timeout: 15000 });
  await shot(page, 'entries.png');

  await page.getByRole('button', { name: `View ${TODAY}` }).click();
  await page.getByTestId('day-wheat').getByRole('button', { name: 'Delete entry' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByText('Deleted', { exact: true }).waitFor();
  assert.ok(!(await read(page, `${MONTH}.csv`)).includes('WHEAT_IN'));
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Undo/ }).click();
  await page.getByText('Undone').waitFor();
  assert.ok((await read(page, `${MONTH}.csv`)).includes('WHEAT_IN'));
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('works offline after the first visit, and offers Update available when a new version is out', { skip: !!process.env.E2E_URL }, async () => {
  const { ctx, page } = await open();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await ctx.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Open folder' }).waitFor();
  await ctx.setOffline(false);

  // A new version is deployed: the waiting worker is offered with Reload.
  const swPath = join(root, 'sw.js');
  writeFileSync(swPath, readFileSync(swPath, 'utf8').replace(/const VERSION = '[^']+'/, "const VERSION = '9.9.9'"));
  await page.reload();
  const toast = page.getByText('Update available');
  await toast.waitFor({ timeout: 15000 });
  assert.match(await page.locator('body').textContent(), /→ v9\.9\.9/);
  await page.getByTestId('update-reload').click();
  await page.waitForFunction(async () => (await caches.keys()).includes('mill-v9.9.9'));
  assert.deepEqual(page.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  await ctx.close();
});
