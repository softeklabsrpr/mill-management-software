// Screen checks (ported from v1's render tests) on the real page in headless Chromium, with a simulated
// folder seeded with today's entries: cards, forms and their checks, Enter to next, views, filters,
// the day drawer, edit and cancel, old entries, the colour scheme. Run: npm run e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Calc from '../../js/calc.js';
import Csv from '../../js/csv.js';
import { LIVE, MONTH, TODAY, SETTINGS_V30, startSite, launch, open, read, toastIs, openFolder } from './helpers.js';

// Today: wheat 10 bags / 500 kg at ₹25; production at 08:00, 4 bags / 200 kg of wheat -> Mill Atta 6 bags of 25 kg (150) and
// Choker Mota 1 bag of 30 kg (30); and one old SOLD row. A `raw` row (a v2 whole-day production) is put in as it is.
function seed(extra = []) {
  const rows = [];
  let i = 0;
  for (const input of [
    { type: 'WHEAT_IN', date: TODAY, bags: '10', weight_kg: '500', rate_per_kg: '25', party: 'Supplier A' },
    { type: 'PRODUCTION_HOUR', date: TODAY, hour: '08:00', bags: '4', weight_kg: '200', 'bags.atta.25': '6', 'bags.chokar.30': '1' },
    ...extra,
  ]) {
    const { row, error } = input.raw ? { row: { ...Calc.emptyRow(input.raw), ...input.raw } } : Calc.buildEntry(input, rows);
    if (error) throw new Error(error);
    rows.push({ ...row, id: input.raw?.id || 'seed' + ++i, created_at: `${TODAY}T08:00:0${i}.000Z` });
  }
  const sold = Object.fromEntries(Calc.COLUMNS.map((c) => [c, '']));
  rows.push({ ...sold, id: 'old1', date: TODAY, type: 'SOLD', product: 'Mill Atta', bags: '2', weight_kg: '100', amount: '3000', created_at: `${TODAY}T09:00:00.000Z` });
  return { [`${MONTH}.csv`]: Csv.toCsv(rows), 'settings.json': SETTINGS_V30 };
}

let browser, site;
before(async () => { browser = await launch(); site = await startSite(); });
after(async () => { await browser?.close(); site?.close(); });

async function start(extra) {
  const { ctx, page } = await open(browser, site.url, seed(extra));
  await openFolder(page);
  return { ctx, page };
}
const text = (page, id) => page.getByTestId(id).textContent();
// A By-day cell: the row of the date, the column of the field.
const dayCell = (page, date, col) => page.locator(`[data-testid="entries-grid"] [row-id="d${date}"] [col-id="${col}"]`).first().textContent();
const totalCell = (page, col) => page.locator(`[data-testid="entries-grid"] [row-id="total"] [col-id="${col}"]`).first().textContent();

test('Today cards, horizontal entry tabs, By day groups today, old SOLD rows hidden but noted, no column filters', { skip: LIVE }, async () => {
  const { ctx, page } = await start();
  assert.match(await text(page, 'card-wheat-bought'), /10 bags/);
  assert.match(await text(page, 'card-wheat-bought'), /₹12,500/);
  assert.match(await text(page, 'card-processed'), /^Wheat used200 kg4 bags · 1 hour entered/);
  assert.match(await text(page, 'card-products'), /180 kg · 7 bags/);
  assert.match(await text(page, 'card-products'), /Mill Atta 150 \(83\.33%\)/);
  assert.doesNotMatch(await text(page, 'card-products'), /Dalia/, 'Dalia is not made any more: no badge without data');
  assert.match(await text(page, 'card-wastage'), /^Recovery90%Wastage 20 kg/);
  assert.match(await text(page, 'card-bags'), /^Empty bags4 in hand/);
  assert.match(await text(page, 'card-stock'), /6 bags.*300 kg/);
  // Horizontal tabs: the pages in the top bar, the entry types across the top of the entry card.
  // v2.1.0: 4 entry tabs (Product stock added) and 4 pages (Gate pass added).
  assert.equal(await page.locator('.nav-tabs.card-header-tabs[aria-label="New entry"] .nav-link').count(), 4);
  const [a, b] = await page.locator('[aria-label="New entry"] .nav-link').evaluateAll((els) => els.slice(0, 2).map((e) => e.getBoundingClientRect()));
  assert.ok(b.left > a.right - 1 && Math.abs(a.top - b.top) < 2, 'entry tabs side by side');
  assert.equal(await page.locator('#pageTabs [role="tab"]').count(), 4);

  const grid = page.getByTestId('entries-grid');
  assert.equal(await grid.getAttribute('data-view'), 'day');
  assert.equal(await grid.getAttribute('data-row-count'), '1');
  assert.equal(await text(page, 'grid-count'), 'Showing 1 of 1 days');
  const headers = await grid.locator('.ag-header').textContent();
  for (const g of ['Wheat bought', 'Production', 'Empty bags']) assert.ok(headers.includes(g), g);
  assert.equal(await dayCell(page, TODAY, 'wheat_amount'), '₹12,500');
  assert.equal(await dayCell(page, TODAY, 'wheat_bags'), '10');
  assert.equal(await dayCell(page, TODAY, 'prod_bags'), '4');
  assert.equal(await dayCell(page, TODAY, 'atta_kg'), '150 83.33%', 'kg with its share of the day');
  assert.equal(await dayCell(page, TODAY, 'maida_kg'), '–');
  assert.equal(await dayCell(page, TODAY, 'products_kg'), '180');
  assert.equal(await dayCell(page, TODAY, 'packed_bags'), '7');
  assert.equal(await dayCell(page, TODAY, 'recovery_pct'), '90%');
  assert.equal(await dayCell(page, TODAY, 'hours'), '1');
  assert.ok(!headers.includes('Dalia'), 'no Dalia column without Dalia data');
  assert.equal(await dayCell(page, TODAY, 'wastage_kg'), '20');
  assert.equal(await dayCell(page, TODAY, 'bags_sold'), '–');
  // The SOLD row is in no sum (Mill Atta stays 150), and a note says it is hidden.
  assert.equal(await totalCell(page, 'atta_kg'), '150 83.33%');
  assert.equal(await totalCell(page, 'wheat_amount'), '₹12,500');
  assert.equal(await text(page, 'old-note'), '1 old entry hidden · Show');
  assert.equal(await grid.locator('.ag-floating-filter, .ag-header-cell-menu-button, .ag-header-cell-filter-button').count(), 0);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('one calm colour scheme: Tabler primary + grays; green/red only for success and errors; no custom CSS', { skip: LIVE }, async () => {
  const { ctx, page } = await start([{ type: 'EMPTY_BAGS_SOLD', date: TODAY, bags: '2', amount: '12' }]);
  for (const tab of ['History', 'Settings', 'Entries']) {
    await page.getByRole('tab', { name: tab }).click();
    await page.waitForTimeout(200);
    const classes = await page.evaluate(() => [...document.querySelectorAll('body *')].map((el) => el.getAttribute('class') || '').join(' '));
    assert.doesNotMatch(classes, /\b(bg|text|btn|badge|alert)-(orange|teal|cyan|purple|pink|indigo|lime|yellow|azure)\b/, tab);
    assert.equal(await page.locator('style:not([id^="ag-"]):not([data-ag-scope])').evaluateAll((s) => s.filter((x) => !/ag-/.test(x.textContent.slice(0, 2000))).length), 0, 'no own style blocks');
  }
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('wheat bought: checks inline, Enter moves to the next field, total price works out the rate, saves and clears', { skip: LIVE }, async () => {
  const { ctx, page } = await start();
  const f = page.getByRole('form', { name: 'Wheat bought' });
  await f.getByRole('button', { name: /save wheat bought/i }).click();
  await f.getByText('Bags is required.').waitFor();
  await f.getByText('Weight (kg) is required.').waitFor();
  assert.equal(await f.getByLabel(/^Bags/).evaluate((e) => e.classList.contains('is-invalid')), true);
  await f.getByLabel(/^Bags/).fill('0');
  await f.getByText('Bags must be more than 0.').waitFor();
  await f.getByLabel(/^Bags/).fill('12');
  await f.getByLabel(/^Bags/).press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'weight_kg');
  await f.getByLabel(/^Weight/).fill('600');
  await f.getByRole('radio', { name: 'Total price' }).click();
  await f.getByLabel('Total price (₹)').fill('15,300');
  assert.match(await f.getByTestId('price-worked').textContent(), /₹25\.5 per kg/);
  await f.getByLabel(/^Supplier/).fill('Supplier B');
  await f.getByLabel(/^Supplier/).press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'note');
  await f.getByLabel(/^Note/).press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.type), 'submit', 'Enter on the last field goes to Save');
  await page.keyboard.press('Enter');
  await toastIs(page, 'Saved');
  assert.match(await read(page, `${MONTH}.csv`), new RegExp(`,${TODAY},WHEAT_IN,,12,600,25.5,15300,Supplier B,`));
  await page.waitForFunction(() => document.querySelector('[data-testid="card-wheat-bought"]').textContent.includes('22 bags'));
  assert.equal(await dayCell(page, TODAY, 'wheat_bags'), '22');
  assert.equal(await dayCell(page, TODAY, 'wheat_amount'), '₹27,800');
  assert.equal(await f.getByLabel(/^Bags/).inputValue(), '');
  assert.equal(await f.getByLabel(/^Supplier/).inputValue(), '');
  assert.equal(await f.getByLabel('Date').inputValue(), TODAY);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('production by the hour: bags of each size, live packed weight, recovery and difference; the hour moves on; one entry per hour', { skip: LIVE }, async () => {
  const { ctx, page } = await start();
  await page.getByRole('tab', { name: /production/i }).click();
  const f = page.getByRole('form', { name: 'Production' });
  await f.getByLabel('Hour', { exact: true }).selectOption('10:00');
  await f.getByRole('button', { name: /save production/i }).click();
  await f.getByText('Enter the bags packed of at least one product.').waitFor();
  // The prototype's example: 5,000 kg of wheat; Maida 1st 40 × 50 kg, Mill Atta 20 × 25 kg, Choker Mota 10 × 45 kg.
  await f.getByLabel(/^Wheat used/).fill('5000');
  await f.getByLabel('Maida 1st 50 kg bags').fill('40');
  await f.getByLabel('Mill Atta 25 kg bags').fill('20');
  await f.getByLabel('Choker Mota 45 kg bags').fill('10');
  assert.equal(await f.locator('[data-testid="bag-grid"] tr[data-product="Mill Atta"] [data-testid="line-kg"]').textContent(), '500');
  assert.equal(await f.locator('[data-testid="bag-grid"] tr[data-product="Maida 1st"] [data-testid="line-bags"]').textContent(), '40');
  assert.match(await f.getByTestId('live-products').textContent(), /2,950 kg/);
  assert.equal(await f.getByTestId('live-bags').textContent(), '70');
  assert.equal(await f.getByTestId('live-recovery').textContent(), '59%');
  assert.match(await f.getByTestId('live-wastage').textContent(), /2,050 kg/);
  assert.match(await f.getByTestId('live-shares').textContent(), /Maida 1st 67\.8%/);
  await f.getByText(/Only 300 kg of wheat in stock; this hour uses 5000 kg/).waitFor(); // a warning, not a block
  await f.getByRole('button', { name: /save production/i }).click();
  await toastIs(page, 'Saved');
  const saved = Csv.parseMonth(await read(page, `${MONTH}.csv`)).find((r) => r.type === 'PRODUCTION_HOUR' && r.hour === '10:00');
  assert.deepEqual([saved.weight_kg, saved.maida_kg, saved.atta_kg, saved.chokar_kg, saved.suji2_kg, saved.bags_by_size], ['5000', '2000', '500', '450', '0', 'maida 50x40; chokar 45x10; atta 25x20']);
  // The form is ready for the next hour of the same day.
  assert.equal(await f.getByLabel('Hour', { exact: true }).inputValue(), '11:00');
  assert.equal(await f.getByLabel('Maida 1st 50 kg bags').inputValue(), '');
  assert.equal(await f.getByLabel('Date').inputValue(), TODAY);
  await page.waitForFunction((d) => document.querySelector(`[row-id="d${d}"] [col-id="hours"]`)?.textContent === '2', TODAY);
  assert.equal(await dayCell(page, TODAY, 'packed_bags'), '77');
  assert.equal(await dayCell(page, TODAY, 'atta_kg'), '650 20.77%');
  // The same hour again is refused.
  await f.getByLabel('Hour', { exact: true }).selectOption('10:00');
  await f.getByLabel('Mill Atta 25 kg bags').fill('1');
  await f.getByRole('button', { name: /save production/i }).click();
  await f.getByText(/is already saved\. Edit that hour instead\./).waitFor();
  // The Production view lists the hours.
  await page.getByTestId('view-switch').getByRole('radio', { name: 'Production' }).click();
  const hp = await page.getByTestId('entries-grid').locator('.ag-header').textContent();
  assert.ok(hp.includes('Hour') && hp.includes('Bags packed') && hp.includes('Maida 1st kg') && hp.includes('Choker Mota kg'), hp);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('an old (v2) whole-day production row counts in the totals, shows as Whole day, and is delete-only', { skip: LIVE }, async () => {
  const old = { id: 'v2day', date: TODAY, type: 'PRODUCTION', bags: '2', weight_kg: '100', atta_kg: '60', maida_kg: '20', dalia_kg: '10', chokar_kg: '5' };
  const { ctx, page } = await start([{ raw: old }]);
  assert.equal(await dayCell(page, TODAY, 'products_kg'), '275');
  assert.equal(await dayCell(page, TODAY, 'prod_kg'), '300');
  assert.equal(await dayCell(page, TODAY, 'dalia_kg'), '10 3.64%', 'old Dalia stays visible');
  assert.match(await text(page, 'card-products'), /Maida 1st 20/);
  await page.getByTestId('view-switch').getByRole('radio', { name: 'Production' }).click();
  const g = page.getByTestId('entries-grid');
  await g.locator('[row-id="v2day"]').first().waitFor();
  assert.match((await g.locator('[row-id="v2day"]').allTextContents()).join(' '), /Whole day/);
  assert.equal(await g.locator('[row-id="v2day"]').getByRole('button', { name: 'Edit entry' }).count(), 0);
  // Dalia is not offered for new entries.
  await page.getByRole('tab', { name: /production/i }).click();
  assert.equal(await page.locator('[data-testid="bag-grid"] tr[data-product="Dalia"]').count(), 0);
  await g.locator('[row-id="v2day"]').getByRole('button', { name: 'Delete entry' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await toastIs(page, 'Deleted');
  assert.ok(!(await read(page, `${MONTH}.csv`)).includes('v2day'));
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('empty bags: bags in hand, more than in hand is refused, sell and discard', { skip: LIVE }, async () => {
  const { ctx, page } = await start();
  await page.getByRole('tab', { name: /empty bags/i }).click();
  assert.equal(await text(page, 'bags-in-hand'), 'Bags in hand: 4');
  const f = page.getByRole('form', { name: 'Sell bags' });
  await f.getByLabel(/^Bags sold/).fill('5');
  await f.getByLabel('Rate (₹ per bag)').fill('6');
  await f.getByRole('button', { name: /save bags sold/i }).click();
  await f.getByText('Only 4 empty bags in hand.').waitFor();
  await f.getByLabel(/^Bags sold/).fill('3');
  await f.getByRole('button', { name: /save bags sold/i }).click();
  await page.getByTestId('bags-in-hand').getByText('Bags in hand: 1').waitFor();
  assert.match(await read(page, `${MONTH}.csv`), /,EMPTY_BAGS_SOLD,,3,,,18,/);
  await page.getByRole('radio', { name: 'Discard / lost' }).click();
  const d = page.getByRole('form', { name: 'Discard bags' });
  await d.getByLabel(/^Bags discarded/).fill('1');
  await d.getByLabel(/^Reason/).fill('torn');
  await d.getByRole('button', { name: /save bags discarded/i }).click();
  await page.getByTestId('bags-in-hand').getByText('Bags in hand: 0').waitFor();
  await page.getByText('No empty bags in hand').waitFor();
  assert.equal(await d.getByLabel(/^Bags discarded/).isDisabled(), true);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('day drawer by type with old entries; edit from it locks the date and other tabs, Cancel leaves the entry as it was', { skip: LIVE }, async () => {
  const { ctx, page } = await start();
  await page.locator(`[row-id="d${TODAY}"] [col-id="wheat_bags"]`).first().click(); // clicking the row opens the day
  const drawer = page.getByTestId('day-drawer');
  await drawer.waitFor();
  assert.match(await page.getByTestId('day-wheat').textContent(), /Supplier A/);
  assert.match(await page.getByTestId('day-production').textContent(), /150/);
  assert.match(await page.getByTestId('day-bags').textContent(), /Nothing entered/);
  assert.match(await page.getByTestId('day-old').textContent(), /Product sold \(hidden\): Mill Atta/);
  assert.equal(await page.getByTestId('day-old').getByRole('button', { name: 'Edit entry' }).count(), 0, 'old rows: Delete only');
  await page.getByTestId('day-production').getByRole('button', { name: 'Edit entry' }).click();
  await page.locator('#dayDrawer').waitFor({ state: 'hidden' });
  const banner = page.getByTestId('editing-banner');
  assert.match(await banner.textContent(), new RegExp(`Editing entry from ${TODAY}`));
  const f = page.getByRole('form', { name: 'Production' });
  assert.equal(await f.getByLabel('Mill Atta 25 kg bags').inputValue(), '6');
  assert.equal(await f.getByLabel('Hour', { exact: true }).inputValue(), '08:00');
  assert.equal(await f.getByLabel('Date').isDisabled(), true);
  assert.equal(await page.getByRole('tab', { name: /wheat bought/i }).isDisabled(), true);
  await f.getByLabel('Mill Atta 25 kg bags').fill('7');
  await f.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await banner.isHidden(), true);
  assert.equal(await f.getByLabel('Mill Atta 25 kg bags').inputValue(), '', 'an empty form again');
  assert.equal(await page.getByRole('tab', { name: /wheat bought/i }).isDisabled(), false);
  const first = () => Csv.parseMonth(text0).find((r) => r.type === 'PRODUCTION_HOUR');
  let text0 = await read(page, `${MONTH}.csv`);
  assert.deepEqual([first().atta_kg, first().chokar_kg, first().bags_by_size], ['150', '30', 'chokar 30x1; atta 25x6']);
  // Nothing changed: no confirm, nothing written.
  await page.getByTestId('view-switch').getByRole('radio', { name: 'Production' }).click();
  await page.getByTestId('entries-grid').getByRole('button', { name: 'Edit entry' }).click();
  await f.getByRole('button', { name: 'Save changes' }).click();
  await toastIs(page, 'Nothing changed');
  // A real change: the confirm lists it per bag size, and the kg follow.
  await page.getByTestId('entries-grid').getByRole('button', { name: 'Edit entry' }).click();
  await f.getByLabel('Mill Atta 25 kg bags').fill('8');
  await f.getByRole('button', { name: 'Save changes' }).click();
  assert.match(await page.getByTestId('change-list').textContent(), /Mill Atta 25 kg bags6\s*8/);
  await page.getByRole('button', { name: 'Yes, save changes' }).click();
  await toastIs(page, 'Changes saved');
  text0 = await read(page, `${MONTH}.csv`);
  assert.deepEqual([first().atta_kg, first().bags_by_size], ['200', 'chokar 30x1; atta 25x8']);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('edit a sale: its own bags count back in (sold 3 with 1 left in hand allows up to 4)', { skip: LIVE }, async () => {
  const { ctx, page } = await start([{ type: 'EMPTY_BAGS_SOLD', date: TODAY, bags: '3', rate_per_bag: '6' }]);
  await page.getByTestId('view-switch').getByRole('radio', { name: 'Empty bags' }).click();
  await page.getByTestId('entries-grid').getByRole('button', { name: 'Edit entry' }).click();
  assert.match(await text(page, 'bags-usable'), /up to 4 \(its own 3 count back in\)/);
  const f = page.getByRole('form', { name: 'Sell bags' });
  await f.getByLabel(/^Bags sold/).fill('5');
  await f.getByRole('button', { name: 'Save changes' }).click();
  await f.getByText('Only 4 empty bags in hand.').waitFor();
  await f.getByLabel(/^Bags sold/).fill('4');
  await f.getByRole('button', { name: 'Save changes' }).click();
  assert.match(await page.getByTestId('change-list').textContent(), /Bags3\s*4/);
  await page.getByRole('button', { name: 'Yes, save changes' }).click();
  await toastIs(page, 'Changes saved');
  assert.match(await read(page, `${MONTH}.csv`), /,EMPTY_BAGS_SOLD,,4,,,24,/);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('views and filters: each type view has only its columns; the dates narrow; Clear filters clears them', { skip: LIVE }, async () => {
  const prev = Calc.prevMonth(MONTH) + '-10';
  const { ctx, page } = await start([{ type: 'WHEAT_IN', date: prev, bags: '2', weight_kg: '100', rate_per_kg: '20' }]);
  const grid = page.getByTestId('entries-grid');
  assert.equal(await text(page, 'grid-count'), 'Showing 2 of 2 days');
  await page.getByTestId('view-switch').getByRole('radio', { name: 'Wheat bought' }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="entries-grid"]').dataset.view === 'WHEAT_IN');
  const h = await grid.locator('.ag-header').textContent();
  assert.ok(h.includes('Supplier') && !h.includes('Mill Atta'), h);
  assert.equal(await text(page, 'grid-count'), 'Showing 2 of 2 entries');
  await page.getByLabel('Date from').fill(prev);
  await page.getByLabel('Date from').dispatchEvent('change');
  assert.equal(await text(page, 'grid-count'), 'Showing 1 of 2 entries');
  // The date stays when the view changes.
  await page.getByTestId('view-switch').getByRole('radio', { name: 'By day' }).click();
  assert.equal(await text(page, 'grid-count'), 'Showing 1 of 2 days');
  await page.getByLabel('Date to').fill(TODAY);
  await page.getByLabel('Date to').dispatchEvent('change');
  assert.equal(await text(page, 'grid-count'), 'Showing 2 of 2 days');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  assert.equal(await page.getByLabel('Date from').inputValue(), '');
  await page.getByTestId('view-switch').getByRole('radio', { name: 'Production' }).click();
  const hp = await grid.locator('.ag-header').textContent();
  assert.ok(hp.includes('Recovery %') && !hp.includes('Supplier'), hp);
  await page.getByTestId('view-switch').getByRole('radio', { name: 'Empty bags' }).click();
  assert.ok((await grid.locator('.ag-header').textContent()).includes('Reason / note'));
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('old entries: the note opens them, and they can be deleted', { skip: LIVE }, async () => {
  const { ctx, page } = await start();
  await page.getByTestId('old-note').click();
  await page.getByText('Old entries (not in the table or totals)').waitFor();
  await page.getByTestId('day-old').getByRole('button', { name: 'Delete entry' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await toastIs(page, 'Deleted');
  assert.ok(!(await read(page, `${MONTH}.csv`)).includes(',SOLD,'));
  assert.equal(await page.getByTestId('old-note').isHidden(), true);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('History, Settings, the start screen and helpful empty states', { skip: LIVE }, async () => {
  const { ctx, page } = await open(browser, site.url, {});
  await page.getByRole('heading', { name: 'Mill Management Software' }).waitFor();
  await openFolder(page);
  await page.getByRole('tab', { name: 'History' }).click();
  await page.getByText('Nothing saved yet').waitFor();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByText('No backups yet. One is made with your first entry.').waitFor();
  await page.getByText('No changes yet.').waitFor();
  assert.equal(await text(page, 'data-dir'), 'Mill data');
  await page.reload();
  await page.getByRole('button', { name: 'Continue with Mill data' }).waitFor();
  await page.getByRole('button', { name: 'Choose a different folder' }).waitFor();
  assert.deepEqual(page.errors, []);
  await ctx.close();
});
