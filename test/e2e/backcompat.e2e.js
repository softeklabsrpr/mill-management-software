// v3.0.0 back-compat in headless Chromium: a data folder written by v2.1 (whole-day production, old product names)
// opens with the v2.1 totals under the new names, old rows show and count, and nothing is written by opening it.
// Made-up data only (the v2.1.1 sample folder). Run: npm run e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIVE, repo, startSite, launch, open, read, list, shot, openFolder } from './helpers.js';

const bundle = JSON.parse(readFileSync(join(repo, 'test/fixtures/v2.1-folder.json'), 'utf8'));

let browser, site;
before(async () => { browser = await launch(); site = await startSite(); });
after(async () => { await browser?.close(); site?.close(); });

test('a v2.1 folder opens with its totals under the new product names, and opening it writes nothing', { skip: LIVE }, async () => {
  const { ctx, page } = await open(browser, site.url, bundle.files, { viewport: { width: 1366, height: 768 } });
  await openFolder(page);
  const card = (id) => page.locator('#page-entries').getByTestId(id).textContent();
  // Running totals over every row (today's cards): the same as v2.1 showed.
  assert.match(await card('card-stock'), /753 bags.*37,150 kg in hand/);
  assert.match(await card('card-bags'), /344 in hand/);
  assert.match(await card('card-product-stock'), /20,383 kg/);
  const ps = await card('card-product-stock');
  for (const want of ['Maida 1st 3,560', 'Maida 2nd 1,925', 'Suji Moti 658', 'Choker Mota 10,670', 'Choker Fine 400', 'Mill Atta 2,700', 'Dalia 470']) assert.ok(ps.includes(want), want);
  assert.ok(!/Chokar|Maida IST|Suji 2nd|(?<!Mill |Chakki )Atta|Choker \d|Suji \d/.test(ps), 'only the new names');

  // History, November: the month's products and its whole-day entries.
  await page.locator('#pageTabs [data-page=history]').click();
  await page.locator('#monthSelect').selectOption('2026-11');
  await page.locator('#page-history').getByTestId('card-products').getByText(/1,74,860 kg/).waitFor();
  assert.match(await page.locator('#page-history').getByTestId('card-processed').textContent(), /0 hours entered/);
  const grid = page.locator('#page-history').getByTestId('entries-grid');
  assert.ok((await grid.locator('.ag-header').textContent()).includes('Dalia kg'), 'old Dalia stays visible');
  await page.locator('#page-history').getByTestId('view-switch').getByRole('radio', { name: 'Production' }).click();
  await grid.locator('.ag-row').first().waitFor();
  assert.match((await grid.locator('.ag-row').allTextContents()).join(' '), /Whole day/);
  assert.equal(await grid.getByRole('button', { name: 'Edit entry' }).count(), 0, 'old whole-day rows: Delete only');
  await shot(page, 'v3-v2.1-folder-history.png');

  // Nothing was written: every file is as v2.1 left it, and no backup or log line was added.
  for (const [path, text] of Object.entries(bundle.files)) assert.equal(await read(page, path), text, path);
  assert.equal((await list(page, 'backups')).length, Object.keys(bundle.files).filter((p) => p.startsWith('backups/')).length);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});
