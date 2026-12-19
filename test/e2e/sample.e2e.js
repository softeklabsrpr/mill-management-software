// v2.1.1: "Try with sample data" (?sample=1) copies the made-up sample folder into the browser's private
// storage and opens it; everything then works there. Also: the compact summary cards at 1366 x 768.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { LIVE, startSite, launch, open, addWheat, clearToasts, toastIs, shot } from './helpers.js';

let browser, site, URL_;
before(async () => {
  browser = await launch();
  if (LIVE) URL_ = process.env.E2E_URL;
  else { site = await startSite(); URL_ = site.url; }
});
after(async () => { await browser?.close(); site?.close(); });

// Files of the sample folder in the browser's private storage.
const sampleFiles = (page, sub = '') => page.evaluate(async (sub) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Mill sample data');
  if (sub) d = await d.getDirectoryHandle(sub);
  const names = [];
  for await (const e of d.values()) names.push(e.name);
  return names.sort();
}, sub);

test('the sample button shows only with ?sample=1', async () => {
  const { ctx, page } = await open(browser, URL_, {});
  await page.getByRole('heading', { name: 'Mill Management Software' }).waitFor();
  assert.equal(await page.locator('#sampleCard').isVisible(), false);
  await page.goto(URL_ + '?sample=1');
  await page.getByRole('button', { name: 'Try with sample data' }).waitFor();
  const zip = await page.evaluate(async () => { const r = await fetch(document.getElementById('sampleZip').href); return [r.status, (await r.arrayBuffer()).byteLength]; });
  assert.equal(zip[0], 200);
  assert.ok(zip[1] > 1000);
  await ctx.close();
});

test('Try with sample data opens the sample in browser storage; saving, backups, log and Undo work there', async () => {
  const { ctx, page } = await open(browser, URL_ + '?sample=1', {}, { viewport: { width: 1366, height: 768 } });
  await page.getByRole('button', { name: 'Try with sample data' }).click();
  await page.getByRole('form', { name: 'Wheat bought' }).waitFor();
  assert.equal(await page.locator('#folderName').textContent(), 'Mill sample data');
  assert.match(await page.locator('#folderBadge').getAttribute('class'), /bg-warning-lt/);
  const files = await sampleFiles(page);
  for (const f of ['2026-10.csv', '2026-11.csv', '2026-12.csv', 'backups', 'log.csv']) assert.ok(files.includes(f), f);
  const backups = (await sampleFiles(page, 'backups')).length;

  await addWheat(page, '10', '500', '25');
  assert.equal((await sampleFiles(page, 'backups')).length, backups + 1);
  await clearToasts(page);
  await page.locator('#undoBtn').click();
  await toastIs(page, 'Undone');

  // Gate pass: the suggested number follows the sample's register (it starts at 501), and its passes are listed.
  await page.locator('#pageTabs [data-page=gatepass]').click();
  await page.waitForFunction(() => Number(document.querySelector('#page-gatepass input[name=pass_no]').value) > 501);
  assert.ok((await page.locator('#page-gatepass tr[data-pass]').count()) > 10);

  // History: the months are there, the cards are one compact block and the table is on screen.
  await page.locator('#pageTabs [data-page=history]').click();
  await page.locator('#monthSelect').selectOption('2026-11');
  assert.match(await page.locator('#page-history').getByTestId('card-gate-passes').textContent(), /\d+ passes/);
  const cards = await page.locator('#page-history [data-testid=card-wheat-bought]').boundingBox();
  const stock = await page.locator('#page-history [data-testid=card-product-stock]').boundingBox();
  assert.ok(stock.y + stock.height - cards.y < 230, `cards are ${stock.y + stock.height - cards.y}px tall`);
  const header = await page.locator('#page-history .ag-header').boundingBox();
  assert.ok(header.y + header.height < 768, `table header ends at ${header.y + header.height}`);
  await shot(page, 'v2.1.1-history.png');

  await page.locator('#pageTabs [data-page=settings]').click();
  await page.getByText('This is the made-up sample data').waitFor();
  assert.ok((await page.getByTestId('change-log').locator('tbody tr').count()) >= 5);

  // A second press starts the sample again from the beginning.
  await page.goto(URL_ + '?sample=1');
  await page.getByRole('button', { name: 'Try with sample data' }).click();
  await page.getByRole('form', { name: 'Wheat bought' }).waitFor();
  assert.equal((await sampleFiles(page, 'backups')).length, backups);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('Change folder from the sample never copies the sample into the real folder', async () => {
  const { ctx, page } = await open(browser, URL_ + '?sample=1', {});
  await page.getByRole('button', { name: 'Try with sample data' }).click();
  await page.getByRole('form', { name: 'Wheat bought' }).waitFor();
  await page.locator('#pageTabs [data-page=settings]').click();
  await page.getByRole('button', { name: 'Change folder' }).click();
  await toastIs(page, 'Folder changed');
  assert.match(await page.locator('#toasts').textContent(), /0 month file\(s\) copied/);
  assert.equal(await page.locator('#folderName').textContent(), 'Mill data');
  assert.deepEqual(await page.evaluate(() => window.__list('')), []);
  await ctx.close();
});
