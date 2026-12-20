// Shared set-up for the browser tests: a local copy of the site served on 127.0.0.1 under the same path
// as GitHub Pages, headless Chromium, and a simulated folder picker.
// The folder picker returns a real File System Access folder from the test browser's private origin
// storage, standing in for the user's folder. Permission is simulated as on a real visit: "prompt" after a
// reload until Continue is pressed. Needs a Chromium: CHROME=/path/to/chrome (or a Playwright browser install).
// SHOTS=/some/dir saves screenshots. E2E_URL tests a deployed copy (tests that change the served files are skipped).
import { createServer } from 'node:http';
import { cpSync, readFileSync, mkdtempSync, rmSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

export const repo = fileURLToPath(new URL('../..', import.meta.url));
export const BASE = '/mill-management-software/';
export const SHOTS = process.env.SHOTS;
export const LIVE = !!process.env.E2E_URL;
const pad = (n) => String(n).padStart(2, '0');
const d = new Date();
export const TODAY = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const MONTH = TODAY.slice(0, 7);
// A month file written by v2.1 (one production entry per day, old product names): every test folder starts with it.
export const SAMPLE = readFileSync(join(repo, 'test/fixtures/v2.1-month-2026-11.csv'), 'utf8');
// A settings.json with v3.0's bag sizes (the screens' tests type into these boxes).
export const SETTINGS_V30 = JSON.stringify({ bag_sizes: {
  maida: [50, 44, 47, 30, 25, 45, 49, 40, 56, 33], maida2: [50, 25, 10, 45], suji: [50, 30, 44, 49, 25], suji2: [50, 25, 10],
  chokar: [45, 25, 30, 47, 48], chokar_fine: [48, 47, 30], atta: [50, 25, 10, 5], chakki_atta: [50, 25],
}, choker_limit_pct: 30, mill_name: '', print_rates: true }, null, 2) + '\n';

const SITE = ['index.html', 'manifest.webmanifest', 'sw.js', 'precache.js', 'js', 'icons', 'vendor', 'samples'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.json': 'application/json', '.zip': 'application/zip' };

// The files of a v1-made data folder (test/fixtures/v1-folder), as { 'path/name': text }.
export function folderFiles(dir) {
  const out = {};
  const walk = (p) => { for (const n of readdirSync(p)) { const f = join(p, n); if (statSync(f).isDirectory()) walk(f); else out[relative(dir, f).split('\\').join('/')] = readFileSync(f, 'utf8'); } };
  walk(dir);
  return out;
}

/** Serves a copy of the site (or `from`, e.g. a v1 build) at BASE. site.use(dir) swaps what is served. */
export async function startSite(from) {
  const root = mkdtempSync(join(tmpdir(), 'mill-e2e-'));
  if (from) cpSync(from, root, { recursive: true });
  else for (const f of SITE) cpSync(join(repo, f), join(root, f), { recursive: true });
  let served = root;
  const server = createServer((req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!path.startsWith(BASE)) { res.writeHead(404).end(); return; }
    path = path.slice(BASE.length) || 'index.html';
    const file = join(served, path);
    if (!file.startsWith(served)) { res.writeHead(403).end(); return; }
    try {
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(readFileSync(file));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    root,
    url: `http://127.0.0.1:${server.address().port}${BASE}`,
    use(dir) { served = dir; },
    close() { server.close(); rmSync(root, { recursive: true, force: true }); },
  };
}

export const launch = () => chromium.launch({ executablePath: process.env.CHROME || undefined });

/**
 * A new browser context on `url` with a simulated folder holding `files` ({ 'name.csv': text, 'backups/x.csv': text }).
 * fail(name) -> true makes writes to that file fail as if it were open in Excel (window.__lock).
 */
// alwaysGranted: the browser keeps the permission between visits ("Allow on every visit" in Chrome / Edge).
export async function open(browser, url, files = { '2026-11.csv': SAMPLE }, { viewport = { width: 1440, height: 1000 }, colorScheme = 'light', alwaysGranted = false } = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme });
  await ctx.addInitScript(({ files, alwaysGranted }) => {
    const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Mill data', { create: true });
    window.showDirectoryPicker = async () => {
      if (!localStorage.getItem('e2e.seeded')) {
        const dir = await folder();
        for (const [path, text] of Object.entries(files)) {
          const parts = path.split('/');
          let d = dir;
          for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
          const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable();
          await w.write(text); await w.close();
        }
        localStorage.setItem('e2e.seeded', '1');
      }
      return folder();
    };
    // As on a real visit: permission must be asked again after a reload (one click: Continue).
    let granted = false;
    FileSystemHandle.prototype.queryPermission = async function () { return alwaysGranted || granted || !localStorage.getItem('e2e.seeded') ? 'granted' : 'prompt'; };
    FileSystemHandle.prototype.requestPermission = async function () { granted = true; return 'granted'; };
    // window.__lock = 'name.csv' makes writing that file fail, as when Excel has it open.
    const create = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = function (...a) {
      if (window.__lock && (this.name === window.__lock || this.name === window.__lock + '.tmp')) return Promise.reject(new DOMException('locked (simulated)', 'NoModificationAllowedError'));
      return create.apply(this, a);
    };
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
  }, { files, alwaysGranted });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  await page.goto(url);
  return { ctx, page };
}

export const read = (page, path) => page.evaluate((p) => window.__read(p), path);
export const list = (page, path) => page.evaluate((p) => window.__list(p), path);
export const shot = (page, name, opts = {}) => SHOTS && page.screenshot({ path: join(SHOTS, name), ...opts });
// Remove the messages on screen, so the next toastIs waits for a new one.
export const clearToasts = (page) => page.evaluate(() => document.getElementById('toasts').replaceChildren());
export const toastIs = (page, title) => page.locator('#toasts .toast strong', { hasText: new RegExp(`^${title}$`) }).first().waitFor();

export async function openFolder(page) {
  await page.getByRole('button', { name: 'Choose data folder' }).click();
  await page.getByRole('form', { name: 'Wheat bought' }).waitFor();
}

export async function addWheat(page, bags, kgs, rate) {
  const f = page.getByRole('form', { name: 'Wheat bought' });
  await f.getByLabel(/^Bags/).fill(bags);
  await f.getByLabel(/^Weight/).fill(kgs);
  await f.getByLabel('Rate (₹ per kg)').fill(rate);
  await clearToasts(page);
  await f.getByRole('button', { name: /save wheat bought/i }).click();
  await toastIs(page, 'Saved');
}
