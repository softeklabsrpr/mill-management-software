// v3.1.0 on the real page (headless Chromium, simulated folder): the % of each product and the Choker % per hour and
// per day, the red Choker check (and its limit in Settings), bag sizes added and removed in Settings (kept in
// settings.json with a backup, a log line and Undo), and an old hour that keeps a removed size when edited.
// Made-up data only. Run: npm run e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Calc from '../../js/calc.js';
import Csv from '../../js/csv.js';
import * as Config from '../../js/config.js';
import { LIVE, MONTH, TODAY, repo, startSite, launch, open, read, list, shot, toastIs, clearToasts, openFolder } from './helpers.js';

// Today, two hours: 08:00 with Choker 20% (Maida 1st 32 × 50 + Choker Mota 8 × 50 = 2,000 kg), and 09:00 with
// Choker 28.25% (Maida 1st 17 × 50 + 5 × 44 kg, Maida 2nd 4 × 50, Choker Mota 8 × 50, Choker Fine 4 × 25 = 1,770 kg).
// Settings: Maida 1st 50 and 44 kg, the rest 50 and 25 kg.
const SETTINGS = Config.toText({ ...Config.defaults(), bag_sizes: { ...Config.defaults().bag_sizes, maida: [50, 44] } });
function seed() {
  const rows = [];
  let i = 0;
  Config.use(Config.parseSettings(SETTINGS));
  for (const input of [
    { type: 'WHEAT_IN', date: TODAY, bags: '100', weight_kg: '5000', rate_per_kg: '25', party: 'Supplier A' },
    { type: 'PRODUCTION_HOUR', date: TODAY, hour: '08:00', bags: '44', weight_kg: '2200', 'bags.maida.50': '32', 'bags.chokar.50': '8' },
    { type: 'PRODUCTION_HOUR', date: TODAY, hour: '09:00', 'bags.maida.50': '17', 'bags.maida.44': '5', 'bags.maida2.50': '4', 'bags.chokar.50': '8', 'bags.chokar_fine.25': '4' },
  ]) {
    const { row, error } = Calc.buildEntry(input, rows);
    if (error) throw new Error(error);
    rows.push({ ...row, id: 'h' + ++i, created_at: `${TODAY}T08:00:0${i}.000Z` });
  }
  Config.use(Config.defaults());
  return { [`${MONTH}.csv`]: Csv.toCsv(rows), 'settings.json': SETTINGS };
}

let browser, site;
before(async () => { browser = await launch(); site = await startSite(); });
after(async () => { await browser?.close(); site?.close(); });

const grid = (page) => page.locator('#page-entries [data-testid="entries-grid"]');
const viewProduction = (page) => page.locator('#page-entries').getByTestId('view-switch').getByRole('radio', { name: 'Production' }).click();
const settingsTab = (page) => page.getByRole('tab', { name: 'Settings' }).click();
const closeDrawer = async (page) => { await page.locator('#dayDrawer .btn-close').click(); await page.locator('#dayDrawer').waitFor({ state: 'hidden' }); };

test('% of each product and Choker % per hour and per day; at or over the limit is red; the limit is a setting', { skip: LIVE }, async () => {
  const { ctx, page } = await open(browser, site.url, seed(), { viewport: { width: 1366, height: 768 } });
  await openFolder(page);
  // By day: the day is (400 + 400 + 100) ÷ 3,770 = 23.87% Choker, under the limit.
  const day = grid(page).locator(`[row-id="d${TODAY}"]`);
  assert.equal(await day.locator('[col-id="choker_pct"]').first().textContent(), '23.87%');
  assert.equal(await day.locator('[col-id="maida_kg"]').first().textContent(), '2,670 70.82%', 'kg with its share of the day');
  // Production view: one line per hour with each product's %, the Choker % and recovery; 09:00 is red.
  await viewProduction(page);
  const h1 = grid(page).locator('[row-id="h2"]'), h2 = grid(page).locator('[row-id="h3"]');
  const textOf = async (l) => (await l.allTextContents()).join(' ');
  const classOf = async (l) => (await l.evaluateAll((els) => els.map((e) => e.className))).join(' ');
  await h2.first().waitFor();
  // Choker % is pinned at the left, so it is checked on its own cell.
  assert.match(await textOf(h1), /1,600 80%.*400 20%.*2,000.*90\.91%/, 'shares and recovery');
  assert.equal(await h1.getByTestId('choker-pct').textContent(), '20%', 'Choker %');
  assert.match(await textOf(h2), /1,070 60\.45%.*200 11\.3%.*400 22\.6%.*100 5\.65%.*1,770/);
  assert.equal(await h2.getByTestId('choker-pct').textContent(), '28.25%');
  assert.ok(!(await classOf(h1)).includes('text-danger'));
  assert.match(await grid(page).locator('.ag-header').textContent(), /Choker %/);
  // 28.25% is under 30: lower the limit to 25% in Settings and 09:00 turns red.
  await settingsTab(page);
  await page.getByLabel('Choker % limit').fill('25');
  await clearToasts(page);
  await page.getByRole('button', { name: 'Save limit' }).click();
  await toastIs(page, 'Settings saved');
  assert.equal(JSON.parse(await read(page, 'settings.json')).choker_limit_pct, 25);
  await page.locator('#pageTabs [data-page=entries]').click();
  await h2.first().waitFor();
  assert.ok((await classOf(h2)).includes('text-danger'), 'the hour at or over the limit is red');
  assert.ok((await h2.locator('[data-testid="choker-pct"]').getAttribute('class')).includes('bg-danger'));
  assert.ok(!(await classOf(h1)).includes('text-danger'));
  assert.match(await page.getByTestId('card-choker').textContent(), /Choker 23\.87%/);
  // The day drawer marks the hour too.
  await page.locator('#page-entries').getByTestId('view-switch').getByRole('radio', { name: 'By day' }).click();
  await grid(page).getByRole('button', { name: `View ${TODAY}` }).click();
  await page.getByTestId('day-production').waitFor();
  assert.equal(await page.getByTestId('day-production').locator('tbody tr[data-choker-over]').count(), 1);
  assert.match(await page.getByTestId('day-production').locator('tbody tr[data-choker-over]').textContent(), /09:00/);
  await shot(page, 'v3.1-drawer.png');
  await closeDrawer(page);
  // The entry form: Choker % live, and the red note at or over the limit (it still saves).
  await page.getByRole('tab', { name: /production/i }).click();
  const f = page.getByRole('form', { name: 'Production' });
  await f.getByLabel('Hour', { exact: true }).selectOption('10:00');
  await f.getByLabel('Maida 1st 50 kg bags').fill('10');
  await f.getByLabel('Choker Mota 50 kg bags').fill('2');
  assert.match(await f.getByTestId('live-choker').textContent(), /16\.67%.*limit 25%/);
  assert.equal(await f.getByTestId('choker-warning').isHidden(), true);
  await f.getByLabel('Choker Fine 25 kg bags').fill('4');
  assert.match(await f.getByTestId('live-choker').textContent(), /^28\.57%/);
  await f.getByTestId('choker-warning').getByText('Choker is 28.57% of this hour\'s packing').waitFor();
  await shot(page, 'v3.1-form-choker.png');
  await f.getByRole('button', { name: /save production/i }).click();
  await toastIs(page, 'Saved');
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('bag sizes in Settings: add and remove (asks first), saved in settings.json with a backup, a log line and Undo', { skip: LIVE }, async () => {
  const { ctx, page } = await open(browser, site.url, seed(), { viewport: { width: 1366, height: 768 } });
  await openFolder(page);
  await settingsTab(page);
  const table = page.getByTestId('bag-sizes');
  const line = (p) => table.locator(`tr[data-product="${p}"]`);
  await table.waitFor();
  assert.equal(await line('Maida 1st').locator('[data-size]').count(), 2);
  assert.deepEqual(await table.locator('tr[data-product] td:first-child').allTextContents(), ['Maida 1st', 'Maida 2nd', 'Suji Moti', 'Suji Barik', 'Choker Mota', 'Choker Fine', 'Mill Atta', 'Chakki Atta']);
  // Add 47 kg to Maida 1st; a size already there is refused.
  await line('Maida 1st').getByLabel('New bag size for Maida 1st (kg)').fill('50');
  await line('Maida 1st').getByRole('button', { name: 'Add' }).click();
  await line('Maida 1st').getByText('Maida 1st already has 50 kg bags.').waitFor();
  await line('Maida 1st').getByLabel('New bag size for Maida 1st (kg)').fill('47');
  await clearToasts(page);
  await line('Maida 1st').getByRole('button', { name: 'Add' }).click();
  await toastIs(page, 'Settings saved');
  assert.deepEqual(JSON.parse(await read(page, 'settings.json')).bag_sizes.maida, [50, 44, 47]);
  assert.ok((await list(page, 'backups')).some((n) => /^settings_.*_edit\.json$/.test(n)), 'backed up first');
  assert.match(await read(page, 'log.csv'), /Settings,"?Maida 1st bag sizes: 50 kg, 44 kg → 50 kg, 44 kg, 47 kg/);
  await page.getByTestId('change-log').getByText(/Maida 1st bag sizes: 50 kg, 44 kg → 50 kg, 44 kg, 47 kg/).waitFor();
  // From the next entry: the Production form has a 47 kg box.
  await page.locator('#pageTabs [data-page=entries]').click();
  await page.getByRole('tab', { name: /production/i }).click();
  const f = page.getByRole('form', { name: 'Production' });
  await f.getByLabel('Maida 1st 47 kg bags').waitFor();
  // Undo takes it back off.
  await clearToasts(page);
  await page.locator('#undoBtn').click();
  await toastIs(page, 'Undone');
  assert.deepEqual(JSON.parse(await read(page, 'settings.json')).bag_sizes.maida, [50, 44]);
  assert.equal(await f.getByLabel('Maida 1st 47 kg bags').count(), 0);
  // Remove Chakki Atta 25 kg: it asks first; Keep it changes nothing.
  await settingsTab(page);
  await line('Chakki Atta').getByRole('button', { name: 'Remove 25 kg from Chakki Atta' }).click();
  await page.getByText('Nothing saved is changed or deleted').waitFor();
  await shot(page, 'v3.1-settings-remove-confirm.png');
  await page.getByRole('button', { name: 'Keep it' }).click();
  await page.locator('#confirmModal').waitFor({ state: 'hidden' });
  assert.deepEqual(JSON.parse(await read(page, 'settings.json')).bag_sizes.chakki_atta, [50, 25]);
  await line('Chakki Atta').getByRole('button', { name: 'Remove 25 kg from Chakki Atta' }).click();
  await clearToasts(page);
  await page.getByRole('button', { name: 'Remove size' }).click();
  await toastIs(page, 'Settings saved');
  assert.deepEqual(JSON.parse(await read(page, 'settings.json')).bag_sizes.chakki_atta, [50]);
  await shot(page, 'v3.1-settings.png', { fullPage: true });
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('a size removed from Settings: the old hour still shows it and keeps it when edited', { skip: LIVE }, async () => {
  const { ctx, page } = await open(browser, site.url, seed(), { viewport: { width: 1366, height: 768 } });
  await openFolder(page);
  // Remove Maida 1st 44 kg (the 09:00 hour has 5 of them).
  await settingsTab(page);
  await page.getByTestId('bag-sizes').getByRole('button', { name: 'Remove 44 kg from Maida 1st' }).click();
  await clearToasts(page);
  await page.getByRole('button', { name: 'Remove size' }).click();
  await toastIs(page, 'Settings saved');
  await page.locator('#pageTabs [data-page=entries]').click();
  await page.getByRole('tab', { name: /production/i }).click();
  const f = page.getByRole('form', { name: 'Production' });
  assert.equal(await f.getByLabel('Maida 1st 44 kg bags').count(), 0, 'not offered for a new entry');
  // The day drawer still shows the 44 kg bags; Product stock keeps them.
  await grid(page).getByRole('button', { name: `View ${TODAY}` }).click();
  await page.getByTestId('day-sizes').getByText('44 kg × 5').waitFor();
  await closeDrawer(page);
  await page.getByRole('tab', { name: /product stock/i }).click();
  await page.getByTestId('product-stock').locator('tr[data-product="Maida 1st"]').getByText('44 kg × 5').waitFor();
  // Edit 09:00: its own 44 kg box is there with its count, after the current sizes.
  await viewProduction(page);
  await grid(page).locator('[row-id="h3"]').getByRole('button', { name: 'Edit entry' }).click();
  assert.equal(await f.getByLabel('Maida 1st 44 kg bags').inputValue(), '5');
  const labels = await f.locator('[data-testid="bag-grid"] tr[data-product="Maida 1st"] label').allTextContents();
  assert.deepEqual(labels, ['50 kg', '44 kg'], 'the current sizes, then the row\'s own');
  await f.getByLabel('Maida 1st 50 kg bags').fill('18');
  await f.getByRole('button', { name: 'Save changes' }).click();
  const changes = await page.getByTestId('change-list').textContent();
  assert.match(changes, /Maida 1st 50 kg bags17/);
  assert.doesNotMatch(changes, /44 kg/, 'the 44 kg bags are not changed');
  await clearToasts(page);
  await page.getByRole('button', { name: 'Yes, save changes' }).click();
  await toastIs(page, 'Changes saved');
  const h = Csv.parseMonth(await read(page, `${MONTH}.csv`)).find((r) => r.id === 'h3');
  assert.equal(h.bags_by_size, 'maida 50x18 44x5; maida2 50x4; chokar 50x8; chokar_fine 25x4');
  assert.equal(h.maida_kg, '1120');
  // After the edit the form is back to the current sizes only.
  assert.equal(await f.getByLabel('Maida 1st 44 kg bags').count(), 0);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('a v3.0 folder (no settings.json) opens with its totals, offers the sizes it used, and writes nothing', { skip: LIVE }, async () => {
  const bundle = JSON.parse(readFileSync(join(repo, 'test/fixtures/v3.0-folder.json'), 'utf8'));
  const { ctx, page } = await open(browser, site.url, bundle.files, { viewport: { width: 1366, height: 768 } });
  await openFolder(page);
  const ps = await page.locator('#page-entries').getByTestId('card-product-stock').textContent();
  for (const want of ['Maida 1st 4,420', 'Maida 2nd 2,785', 'Suji Moti 2,451', 'Suji Barik 840', 'Choker Mota 3,625', 'Choker Fine 2,672', 'Mill Atta 3,050', 'Chakki Atta 0']) assert.ok(ps.includes(want), want);
  await page.getByRole('tab', { name: /production/i }).click();
  const f = page.getByRole('form', { name: 'Production' });
  await f.getByLabel('Maida 1st 44 kg bags').waitFor();
  await f.getByLabel('Mill Atta 5 kg bags').waitFor();
  await settingsTab(page);
  await page.getByTestId('settings-defaults').waitFor();
  for (const [path, text] of Object.entries(bundle.files)) assert.equal(await read(page, path), text, path);
  assert.ok(!(await list(page, '')).includes('settings.json'), 'nothing written on open');
  assert.deepEqual(page.errors, []);
  await ctx.close();
});
