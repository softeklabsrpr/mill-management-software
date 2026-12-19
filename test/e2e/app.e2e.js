// End-to-end flows of the app in headless Chromium, with a simulated folder (see helpers.js).
// Run: npm run e2e   (CHROME=/path/to/chrome; E2E_URL=<live site> runs the ones that do not change the served files)
// V1_DIST=/path/to/v1/dist also runs the v1 -> v2 update test (a page on v1.0.0 is offered v2 and moves to it).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clearToasts, LIVE, MONTH, TODAY, SAMPLE, repo, folderFiles, startSite, launch, open, read, list, shot, toastIs, openFolder, addWheat } from './helpers.js';

let browser, site, URL_;
before(async () => {
  browser = await launch();
  if (LIVE) URL_ = process.env.E2E_URL;
  else { site = await startSite(); URL_ = site.url; }
});
after(async () => { await browser?.close(); site?.close(); });

test('open folder, add, edit (before -> after confirm), undo, restore a backup, change log Put back, reload -> Continue', async () => {
  const { ctx, page } = await open(browser, URL_);
  await openFolder(page);
  assert.match(await page.getByTestId('app-version').textContent(), /^v\d+\.\d+\.\d+$/);
  assert.equal(await page.getByRole('tab', { name: 'Entries' }).getAttribute('aria-selected'), 'true');

  // Add: the month file is written in the v1 format, a backup and a log line are made.
  await addWheat(page, '10', '500', '25');
  const csv = await read(page, `${MONTH}.csv`);
  assert.ok(csv.startsWith('\uFEFFid,date,type,'), 'BOM + header');
  assert.ok(csv.includes('\r\n') && !/[^\r]\n/.test(csv), 'CRLF only');
  assert.match(csv, new RegExp(`,${TODAY},WHEAT_IN,,10,500,25,12500,`));
  assert.equal((await list(page, 'backups')).length, 1);
  assert.ok((await list(page, '')).includes('log.csv'));
  assert.ok(!(await list(page, '')).some((n) => n.endsWith('.tmp')), 'no .tmp left');

  // Edit from the day drawer: shows what will change, saves only after Yes.
  await page.getByRole('button', { name: `View ${TODAY}` }).click();
  await page.getByTestId('day-wheat').getByRole('button', { name: 'Edit entry' }).click();
  await page.getByTestId('editing-banner').waitFor();
  const f = page.getByRole('form', { name: 'Wheat bought' });
  assert.equal(await f.getByLabel('Date').isDisabled(), true, 'the date is locked');
  await f.getByLabel(/^Bags/).fill('12');
  await f.getByRole('button', { name: 'Save changes' }).click();
  const changes = page.getByTestId('change-list');
  await changes.waitFor();
  assert.match(await changes.textContent(), /Bags10\s*12/);
  // Go back first: nothing is written.
  await page.getByRole('button', { name: 'Go back' }).click();
  await page.locator('#confirmModal').waitFor({ state: 'hidden' });
  assert.match(await read(page, `${MONTH}.csv`), /,WHEAT_IN,,10,500,/);
  await f.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Yes, save changes' }).click();
  await toastIs(page, 'Changes saved');
  assert.match(await read(page, `${MONTH}.csv`), /,WHEAT_IN,,12,500,/);
  assert.equal(await page.getByTestId('editing-banner').isHidden(), true);

  // Undo puts the 10 back.
  const undo = page.getByRole('button', { name: 'Undo' });
  assert.match(await undo.getAttribute('title'), /^Undo: edit Wheat bought/);
  await undo.click();
  await toastIs(page, 'Undone');
  assert.match(await read(page, `${MONTH}.csv`), /,WHEAT_IN,,10,500,/);

  // Settings: the change log shows every change; Put back on the edit line puts the month as before the edit (10 bags).
  await page.getByRole('tab', { name: 'Settings' }).click();
  const log = page.getByTestId('change-log');
  await log.waitFor();
  const logText = await log.textContent();
  for (const s of ['Added', 'Edited', 'Undo', 'Bags: 10 → 12', 'Bags: 12 → 10']) assert.ok(logText.includes(s), s);
  await log.locator('tr', { hasText: 'Bags: 10 → 12' }).getByRole('button', { name: 'Put back' }).click();
  await page.getByRole('button', { name: 'Yes, put it back' }).click();
  await toastIs(page, 'Restored');
  assert.match(await read(page, `${MONTH}.csv`), /,WHEAT_IN,,10,500,/);

  // Backups: Restore the month as it was before the first entry (empty).
  const rows = page.getByTestId('backups').locator('tbody tr');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="backups"] tbody tr').length === 4);
  await clearToasts(page);
  await rows.filter({ hasText: 'Before adding' }).getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('button', { name: 'Yes, put it back' }).click();
  await toastIs(page, 'Restored');
  assert.ok(!(await read(page, `${MONTH}.csv`)).includes('WHEAT_IN'), 'month back to empty');
  assert.equal((await list(page, 'backups')).length, 5, 'each restore backed up the month first');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="backups"] tbody tr').length === 5);

  // Reload: one click on Continue resumes the same folder, on the same page, with the sample month there.
  await page.reload();
  await page.getByRole('button', { name: 'Continue with Mill data' }).click();
  await page.getByTestId('change-log').waitFor();
  await page.getByRole('tab', { name: 'History' }).click();
  await page.getByText('Month summary').waitFor();
  assert.ok((await page.locator('#monthSelect').textContent()).includes('2026-11'));
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('delete asks first and can be undone; a locked file keeps the entry and Try again saves it', async () => {
  const { ctx, page } = await open(browser, URL_);
  await openFolder(page);
  await addWheat(page, '20', '1000', '25.5');

  await page.getByRole('button', { name: `View ${TODAY}` }).click();
  await page.getByTestId('day-wheat').getByRole('button', { name: 'Delete entry' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await toastIs(page, 'Deleted');
  assert.ok(!(await read(page, `${MONTH}.csv`)).includes('WHEAT_IN'));
  await page.getByTestId('day-wheat').getByText('Nothing entered.').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#dayDrawer').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Undo' }).click();
  await toastIs(page, 'Undone');
  assert.ok((await read(page, `${MONTH}.csv`)).includes('WHEAT_IN'));

  // The month file is open in Excel: Not saved, the entry stays in the form, Try again saves it once it is closed.
  await page.evaluate((m) => { window.__lock = m + '.csv'; }, MONTH);
  const f = page.getByRole('form', { name: 'Wheat bought' });
  await f.getByLabel(/^Bags/).fill('3');
  await f.getByLabel(/^Weight/).fill('150');
  await f.getByLabel('Rate (₹ per kg)').fill('30');
  await f.getByRole('button', { name: /save wheat bought/i }).click();
  await toastIs(page, 'Not saved');
  assert.match(await page.locator('#toasts').textContent(), /open in another program/);
  assert.equal(await f.getByLabel(/^Bags/).inputValue(), '3', 'the entry stays in the form');
  assert.ok(!(await read(page, `${MONTH}.csv`)).includes(',3,150,'));
  await page.evaluate(() => { window.__lock = null; });
  await page.locator('#toasts .toast', { hasText: /^Saved/ }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Try again' }).click();
  await toastIs(page, 'Saved');
  assert.ok((await read(page, `${MONTH}.csv`)).includes(',WHEAT_IN,,3,150,30,4500,'));
  assert.equal(await f.getByLabel(/^Bags/).inputValue(), '', 'the form clears after saving');
  assert.deepEqual(page.errors.filter((e) => !/locked/.test(e)), []);
  await ctx.close();
});

test('a v1 data folder (month files, log.csv, backups) opens cleanly', async () => {
  const { ctx, page } = await open(browser, URL_, folderFiles(join(repo, 'test/fixtures/v1-folder')));
  await openFolder(page);
  await page.getByRole('tab', { name: 'History' }).click();
  await page.getByText('Month summary').waitFor();
  assert.equal(await page.locator('#monthSelect').inputValue(), '2026-11');
  const v1 = readFileSync(join(repo, 'test/fixtures/v1-folder/2026-11.csv'), 'utf8');
  const v1Rows = v1.trim().split('\r\n').length - 1;
  assert.match(await page.locator('#page-history').textContent(), new RegExp(`${v1Rows} entries`));
  // The 30 Nov wheat entry v1 edited from 6 to 7 bags.
  await page.getByRole('button', { name: 'View 2026-11-30' }).click();
  assert.match(await page.getByTestId('day-wheat').textContent(), /Supplier B/);
  await page.locator('#dayDrawer').getByRole('button', { name: 'Close' }).click();
  await page.locator('#dayDrawer').waitFor({ state: 'hidden' });

  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByTestId('change-log').waitFor();
  assert.match(await page.getByTestId('change-log').textContent(), /Bags: 6 → 7/);
  assert.equal(await page.getByTestId('backups').locator('tbody tr').count(), 3);
  // Put back the v1 edit: the month is as v1 left it before the edit (6 bags).
  await page.getByTestId('change-log').locator('tr', { hasText: 'Bags: 6 → 7' }).getByRole('button', { name: 'Put back' }).click();
  await page.getByRole('button', { name: 'Yes, put it back' }).click();
  await toastIs(page, 'Restored');
  assert.match(await read(page, '2026-11.csv'), /,2026-11-30,WHEAT_IN,,6,300,26,7800,Supplier B,/);
  // A new change is appended to v1's log.csv in the same format.
  const log = await read(page, 'log.csv');
  assert.ok(log.startsWith('\uFEFFtime,action,month,entry_date,entry_id,type,what,before,after,backup\r\n'));
  assert.equal(log.match(/^\uFEFF/gm).length, 1);
  assert.match(log, /,restore,2026-11,/);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('works offline after the first visit, and offers Update available when a new version is out', { skip: LIVE }, async () => {
  const { ctx, page } = await open(browser, URL_);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await ctx.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Choose data folder' }).waitFor();
  assert.match(await page.locator('#appVersion').textContent(), /^v2\./);
  assert.ok(await page.evaluate(() => getComputedStyle(document.querySelector('.navbar')).display !== 'inline'), 'Tabler CSS loaded offline');
  // The app also works offline.
  await openFolder(page);
  await addWheat(page, '5', '250', '25');
  await ctx.setOffline(false);

  // A new version is deployed: the waiting worker is offered with Reload.
  const v = join(site.root, 'js/version.js');
  writeFileSync(v, readFileSync(v, 'utf8').replace(/APP_VERSION = '[^']+'/, "APP_VERSION = '9.9.9'"));
  await page.reload();
  await page.locator('#updateToast.show').waitFor({ timeout: 15000 });
  assert.match(await page.locator('#updateText').textContent(), /→ v9\.9\.9/);
  await page.getByTestId('update-reload').click();
  await page.waitForFunction(async () => (await caches.keys()).includes('mill-v9.9.9'));
  await page.locator('#appVersion', { hasText: 'v9.9.9' }).waitFor();
  assert.deepEqual(page.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  await ctx.close();
  writeFileSync(v, readFileSync(join(repo, 'js/version.js'), 'utf8'));
});

test('a page on v1.0.0 is offered v2 and moves to it; the remembered folder still gets Continue', { skip: LIVE || !process.env.V1_DIST }, async () => {
  const v1 = await startSite(process.env.V1_DIST);
  const v2 = mkdtempSync(join(tmpdir(), 'mill-v2-'));
  cpSync(site.root, v2, { recursive: true });
  const { ctx, page } = await open(browser, v1.url, { '2026-11.csv': SAMPLE });
  await page.getByRole('button', { name: 'Open folder' }).click();
  await page.getByRole('heading', { name: 'Today' }).waitFor(); // the v1 screen
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  v1.use(v2); // v2 is deployed at the same address
  await page.reload();
  await page.getByText('Update available').waitFor({ timeout: 15000 });
  // The version being released (package.json), not a fixed one.
  const V = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')).version;
  assert.ok((await page.locator('body').textContent()).includes(`v1.0.0 → v${V}`));
  await page.getByTestId('update-reload').click();
  await page.locator('#appVersion', { hasText: 'v' + V }).waitFor({ timeout: 15000 });
  assert.deepEqual(await page.evaluate(() => caches.keys()), ['mill-v' + V]);
  await page.getByRole('button', { name: 'Continue with Mill data' }).click();
  await page.getByRole('form', { name: 'Wheat bought' }).waitFor();
  await shot(page, 'after-update.png');
  await ctx.close();
  v1.close();
});
