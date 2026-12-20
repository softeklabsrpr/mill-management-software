// In headless Chromium with a simulated folder (see helpers.js): the Gate pass page (save, checks, edit with
// before -> after, Undo, a locked file and Try again, delete, print), product stock in kg and in bags of each size
// and its corrections (v3: by bags), old product names, and an old (v2.0.1) month file keeping its rows.
// Made-up data only. Run: npm run e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Calc from '../../js/calc.js';
import Csv from '../../js/csv.js';
import { LIVE, MONTH, TODAY, SETTINGS_V30, startSite, launch, open, read, list, shot, toastIs, clearToasts, openFolder } from './helpers.js';

// Today: wheat 40 bags / 2000 kg; production at 08:00 of 40 bags -> Mill Atta 30 × 50 kg (1500), Maida 1st 4 × 50 kg (200),
// Choker Mota 8 × 25 kg (200).
function seed() {
  const rows = [];
  let i = 0;
  for (const input of [
    { type: 'WHEAT_IN', date: TODAY, bags: '40', weight_kg: '2000', rate_per_kg: '25', party: 'Supplier A' },
    { type: 'PRODUCTION_HOUR', date: TODAY, hour: '08:00', bags: '40', weight_kg: '2000', 'bags.atta.50': '30', 'bags.maida.50': '4', 'bags.chokar.25': '8' },
  ]) {
    const { row, error } = Calc.buildEntry(input, rows);
    if (error) throw new Error(error);
    rows.push({ ...row, id: 'seed' + ++i, created_at: `${TODAY}T08:00:0${i}.000Z` });
  }
  return { [`${MONTH}.csv`]: Csv.toCsv(rows), 'settings.json': SETTINGS_V30 };
}

let browser, site;
before(async () => { browser = await launch(); site = await startSite(); });
after(async () => { await browser?.close(); site?.close(); });

async function start(files = seed()) {
  const { ctx, page } = await open(browser, site.url, files);
  await openFolder(page);
  await page.getByRole('tab', { name: 'Gate pass' }).click();
  await page.getByRole('form', { name: 'Gate pass' }).waitFor();
  return { ctx, page };
}
const form = (page) => page.getByRole('form', { name: 'Gate pass' });
const item = (page, i, label) => form(page).getByTestId('gp-items').locator('tbody tr').nth(i).getByLabel(label, { exact: true });
async function fillPass(page, { party = 'Party A Traders', vehicle = 'XX-01-AB-1234', driver = 'Driver A', items }) {
  const f = form(page);
  await f.getByLabel(/^Party name/).fill(party);
  await f.getByLabel(/^Vehicle no/).fill(vehicle);
  await f.getByLabel(/^Driver/).fill(driver);
  for (let i = 0; i < items.length; i++) {
    if (i > 0) await f.getByRole('button', { name: 'Add item' }).click();
    const [product, bags, filling, rate] = items[i];
    await item(page, i, 'Item').fill(product);
    await item(page, i, 'Bags').fill(bags);
    await item(page, i, 'Filling (kg per bag)').fill(filling);
    await item(page, i, 'Rate (₹ per bag)').fill(rate);
  }
}
const gpRows = (csv) => Csv.parseMonth(csv).filter((r) => r.type === 'GATE_PASS');

test('gate pass: number suggested, live totals, inline checks, saves item lines (BOM + CRLF, backup, log), shows in the list, cards and stock', { skip: LIVE }, async () => {
  const { ctx, page } = await start();
  const f = form(page);
  assert.equal(await f.getByLabel(/^Gate pass no/).inputValue(), '1');
  assert.equal(await f.getByLabel('Date').inputValue(), TODAY);

  // Nothing entered: the checks show under the fields.
  await f.getByRole('button', { name: 'Save gate pass' }).click();
  await f.getByText('Party name is required.').waitFor();
  await f.getByText('Enter at least one item.').waitFor();
  await item(page, 0, 'Item').fill('Mill Atta');
  await f.getByText('Bags is required.').waitFor();

  await fillPass(page, { items: [['Mill Atta', '20', '50', '1500'], ['Chokar', '4', '45', '']] });
  await f.getByLabel(/^Kanta weight/).fill('1200');
  assert.equal(await f.getByTestId('gp-total-bags').textContent(), '24');
  assert.equal(await f.getByTestId('gp-total-kg').textContent(), '1,180 kg');
  assert.equal(await f.getByTestId('gp-total-amount').textContent(), '₹30,000');
  assert.equal(await f.getByTestId('gp-kanta-diff').textContent(), '+20 kg');
  // Choker Mota is in stock in 25 kg bags only: a warning per bag size, and it can still be saved.
  await f.getByText('Only 0 bags of Choker Mota 45 kg in stock; this pass sends 4.').waitFor();
  await shot(page, 'v3-gatepass.png', { fullPage: true });
  await clearToasts(page);
  await f.getByRole('button', { name: 'Save gate pass' }).click();
  await toastIs(page, 'Saved');

  const csv = await read(page, `${MONTH}.csv`);
  assert.ok(csv.startsWith('\uFEFF' + Calc.COLUMNS.join(',') + '\r\n'), 'BOM + full header');
  assert.ok(!/[^\r]\n/.test(csv), 'CRLF only');
  const lines = gpRows(csv);
  assert.deepEqual(lines.map((r) => [r.pass_no, r.product, r.bags, r.filling_kg, r.weight_kg, r.rate_per_bag, r.amount, r.party, r.vehicle, r.kanta_kg]),
    [['1', 'Mill Atta', '20', '50', '1000', '1500', '30000', 'Party A Traders', 'XX-01-AB-1234', '1200'], ['1', 'Choker Mota', '4', '45', '180', '', '', 'Party A Traders', 'XX-01-AB-1234', '1200']], 'the old name Chokar is saved as Choker Mota');
  assert.equal((await list(page, 'backups')).length, 1, 'one backup for the whole pass');
  assert.match(await read(page, 'log.csv'), /Product Mill Atta; Bags 20;.*Gate pass no\. 1/);

  // The form clears and suggests the next number; the list shows the pass.
  assert.equal(await f.getByLabel(/^Gate pass no/).inputValue(), '2');
  assert.equal(await f.getByLabel(/^Party name/).inputValue(), '');
  const row = page.getByTestId('gp-list').locator('tr[data-pass="1"]');
  assert.match(await row.textContent(), /Party A Traders.*Mill Atta 20, Choker Mota 4.*24.*1,180 kg.*₹30,000/);

  // A used number is refused.
  await f.getByLabel(/^Gate pass no/).fill('1');
  await fillPass(page, { items: [['Maida', '2', '50', '1700']] });
  await f.getByRole('button', { name: 'Save gate pass' }).click();
  await f.getByText('Gate pass 1 is already saved. Use another number.').waitFor();
  await f.getByLabel(/^Gate pass no/).fill('2');
  await clearToasts(page);
  await f.getByRole('button', { name: 'Save gate pass' }).click();
  await toastIs(page, 'Saved');

  // Entries: the Today cards count the passes; product stock = made − sent out.
  await page.getByRole('tab', { name: 'Entries' }).click();
  assert.match(await page.getByTestId('card-gate-passes').textContent(), /2 passes.*26 bags · 1,280 kg · ₹33,400/);
  assert.match(await page.getByTestId('card-product-stock').textContent(), /Maida 1st 100.*Choker Mota 20.*Mill Atta 500/);
  assert.equal(gpRows(await read(page, `${MONTH}.csv`)).at(-1).product, 'Maida 1st');
  assert.equal(await page.locator(`[data-testid="entries-grid"] [row-id="d${TODAY}"] [col-id="gp_passes"]`).first().textContent(), '2');
  await clearToasts(page);
  await shot(page, 'v3-entries.png', { fullPage: true });
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('gate pass: edit shows before -> after and saves only after Yes; Undo puts it back; delete removes the whole pass', { skip: LIVE }, async () => {
  const { ctx, page } = await start();
  await fillPass(page, { items: [['Mill Atta', '20', '50', '1500'], ['Maida', '4', '50', '1700']] });
  await form(page).getByRole('button', { name: 'Save gate pass' }).click();
  await toastIs(page, 'Saved');
  const ids = gpRows(await read(page, `${MONTH}.csv`)).map((r) => r.id);

  await page.getByTestId('gp-list').locator('tr[data-pass="1"]').getByRole('button', { name: 'Edit gate pass' }).click();
  await page.getByTestId('gp-editing-banner').waitFor();
  const f = form(page);
  assert.equal(await f.getByLabel('Date').isDisabled(), true, 'the date is locked');
  await item(page, 0, 'Bags').fill('18');
  await f.getByLabel(/^Party name/).fill('Party B Stores');
  await f.getByRole('button', { name: 'Save changes' }).click();
  const changes = page.getByTestId('change-list');
  await changes.waitFor();
  const txt = await changes.textContent();
  assert.match(txt, /PartyParty A TradersParty B Stores/);
  assert.match(txt, /Item 1: Bags2018/);
  await shot(page, 'v3-gatepass-edit-confirm.png');
  await page.getByRole('button', { name: 'Go back' }).click();
  await page.locator('#confirmModal').waitFor({ state: 'hidden' });
  assert.equal(gpRows(await read(page, `${MONTH}.csv`))[0].bags, '20', 'nothing written before Yes');
  await f.getByRole('button', { name: 'Save changes' }).click();
  await clearToasts(page);
  await page.getByRole('button', { name: 'Yes, save changes' }).click();
  await toastIs(page, 'Changes saved');
  let lines = gpRows(await read(page, `${MONTH}.csv`));
  assert.deepEqual(lines.map((r) => [r.id, r.party, r.bags, r.amount]), [[ids[0], 'Party B Stores', '18', '27000'], [ids[1], 'Party B Stores', '4', '6800']]);
  assert.equal(await page.getByTestId('gp-editing-banner').isHidden(), true);

  await clearToasts(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await toastIs(page, 'Undone');
  lines = gpRows(await read(page, `${MONTH}.csv`));
  assert.deepEqual(lines.map((r) => [r.party, r.bags]), [['Party A Traders', '20'], ['Party A Traders', '4']]);

  // Delete asks first, removes both lines, and Undo brings them back.
  await page.getByTestId('gp-list').locator('tr[data-pass="1"]').getByRole('button', { name: 'Delete gate pass' }).click();
  await page.getByText('All its items are deleted.').waitFor();
  await clearToasts(page);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await toastIs(page, 'Deleted');
  assert.equal(gpRows(await read(page, `${MONTH}.csv`)).length, 0);
  assert.equal(Csv.parseMonth(await read(page, `${MONTH}.csv`)).length, 2, 'other entries stay');
  await clearToasts(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await toastIs(page, 'Undone');
  assert.equal(gpRows(await read(page, `${MONTH}.csv`)).length, 2);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('gate pass: a month file open in Excel keeps the pass in the form; Try again saves it', { skip: LIVE }, async () => {
  const { ctx, page } = await start();
  await fillPass(page, { items: [['Suji Moti', '5', '25', '900']] });
  await page.evaluate((m) => { window.__lock = m + '.csv'; }, MONTH);
  await form(page).getByRole('button', { name: 'Save gate pass' }).click();
  await toastIs(page, 'Not saved');
  assert.match(await page.locator('#toasts').textContent(), /open in another program.*The gate pass is still in the form/);
  assert.equal(await item(page, 0, 'Bags').inputValue(), '5');
  assert.equal(gpRows(await read(page, `${MONTH}.csv`)).length, 0);
  await page.evaluate(() => { window.__lock = null; });
  await page.getByRole('button', { name: 'Try again' }).click();
  await toastIs(page, 'Saved');
  assert.equal(gpRows(await read(page, `${MONTH}.csv`))[0].product, 'Suji Moti');
  assert.deepEqual(page.errors.filter((e) => !/locked/.test(e)), []);
  await ctx.close();
});

test('gate pass: Print fills the slip (mill name from Settings, rates optional) and calls window.print', { skip: LIVE }, async () => {
  const { ctx, page } = await start();
  await page.evaluate(() => { window.__prints = 0; window.print = () => { window.__prints++; }; });
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByLabel('Mill name (printed at the top)').fill('Example Flour Mill');
  await clearToasts(page);
  await page.getByRole('button', { name: 'Save printed gate pass' }).click();
  await toastIs(page, 'Settings saved');
  assert.equal(JSON.parse(await read(page, 'settings.json')).mill_name, 'Example Flour Mill', 'kept in the data folder');
  await shot(page, 'v3-settings.png', { fullPage: true });
  await page.getByRole('tab', { name: 'Gate pass' }).click();
  await fillPass(page, { items: [['Mill Atta', '20', '50', '1500'], ['Maida', '4', '50', '1700']] });
  await form(page).getByLabel(/^Order no/).fill('77');
  await form(page).getByRole('button', { name: 'Save gate pass' }).click();
  await toastIs(page, 'Saved');
  await page.getByTestId('gp-list').locator('tr[data-pass="1"]').getByRole('button', { name: 'Print' }).click();
  assert.equal(await page.evaluate(() => window.__prints), 1);
  const slip = page.locator('#printArea [data-testid="slip"]');
  const s = await slip.textContent();
  for (const want of ['Example Flour Mill', 'Gate pass', 'No. 1', 'Party A Traders', 'XX-01-AB-1234', 'Driver A', '77', 'Mill Atta', 'Maida', '₹1,500', '₹36,800', 'Prepared by', 'Driver']) assert.ok(s.includes(want), want);
  // The print layout: only the slip prints (the page is d-print-none while printing).
  assert.equal(await page.locator('.page').evaluate((e) => e.classList.contains('d-print-none')), true);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.locator('.page').isVisible(), false);
  assert.equal(await slip.isVisible(), true);
  await shot(page, 'v3-gatepass-print.png', { fullPage: true });
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  assert.equal(await page.locator('.page').evaluate((e) => e.classList.contains('d-print-none')), false);

  // Without rates.
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByLabel('Print rates and amounts on the gate pass').uncheck();
  await clearToasts(page);
  await page.getByRole('button', { name: 'Save printed gate pass' }).click();
  await toastIs(page, 'Settings saved');
  assert.equal(JSON.parse(await read(page, 'settings.json')).print_rates, false);
  await page.getByRole('tab', { name: 'Gate pass' }).click();
  await page.getByTestId('gp-list').locator('tr[data-pass="1"]').getByRole('button', { name: 'Print' }).click();
  assert.ok(!(await slip.textContent()).includes('₹'), 'no rates on the slip');
  assert.equal(await page.evaluate(() => window.__prints), 2);
  // Print from the Entries table (Gate passes view) too.
  await page.getByRole('tab', { name: 'Entries' }).click();
  await page.getByRole('radio', { name: 'Gate passes' }).click();
  await page.getByTestId('entries-grid').getByRole('button', { name: 'Print gate pass' }).first().click();
  assert.equal(await page.evaluate(() => window.__prints), 3);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('product stock: kg and bags of each size; a correction by bags adds, a minus takes off; a pass takes its size off', { skip: LIVE }, async () => {
  const { ctx, page } = await open(browser, site.url, seed());
  await openFolder(page);
  await page.getByRole('tab', { name: /product stock/i }).click();
  const stock = page.getByTestId('product-stock');
  const line = (p) => stock.locator(`tr[data-product="${p}"]`);
  assert.equal(await line('Mill Atta').locator('td').nth(1).textContent(), '1,500 kg');
  assert.equal(await line('Mill Atta').locator('td').nth(2).textContent(), '50 kg × 30');
  assert.equal(await line('Choker Mota').locator('td').nth(2).textContent(), '25 kg × 8');
  const f = page.getByRole('form', { name: 'Product stock correction' });
  await f.getByRole('button', { name: /save stock correction/i }).click();
  await f.getByText('Enter the bags of at least one product.').waitFor();
  await f.getByLabel('Mill Atta 10 kg bags').fill('25');
  await f.getByLabel('Maida 1st 50 kg bags').fill('−1');
  await f.getByLabel(/^Note/).fill('opening stock');
  assert.equal(await f.locator('[data-testid="bag-grid"] tr[data-product="Maida 1st"] [data-testid="line-kg"]').textContent(), '-50');
  await f.getByRole('button', { name: /save stock correction/i }).click();
  await toastIs(page, 'Saved');
  const adj = Csv.parseMonth(await read(page, `${MONTH}.csv`)).find((r) => r.type === 'STOCK_ADJUST');
  assert.deepEqual([adj.atta_kg, adj.maida_kg, adj.bags_by_size, adj.note], ['250', '-50', 'maida 50x-1; atta 10x25', 'opening stock']);
  await line('Mill Atta').locator('td', { hasText: '1,750 kg' }).waitFor();
  assert.equal(await line('Mill Atta').locator('td').nth(2).textContent(), '50 kg × 3010 kg × 25');
  assert.equal(await line('Maida 1st').locator('td').nth(1).textContent(), '150 kg');
  assert.equal(await line('Maida 1st').locator('td').nth(2).textContent(), '50 kg × 3');
  await clearToasts(page);

  // A gate pass of Mill Atta 50 kg bags takes them off that size only.
  await page.getByRole('tab', { name: 'Gate pass' }).click();
  await fillPass(page, { items: [['Mill Atta', '12', '50', '1500']] });
  await form(page).getByRole('button', { name: 'Save gate pass' }).click();
  await toastIs(page, 'Saved');
  await page.getByRole('tab', { name: 'Entries' }).click();
  await page.getByRole('tab', { name: /product stock/i }).click();
  await line('Mill Atta').locator('td', { hasText: '1,150 kg' }).waitFor();
  assert.equal(await line('Mill Atta').locator('td').nth(2).textContent(), '50 kg × 1810 kg × 25');
  // The day drawer lists the correction and the bags packed by size.
  await page.getByRole('button', { name: `View ${TODAY}` }).click();
  await page.getByTestId('day-stock').getByText('opening stock').waitFor();
  assert.match(await page.getByTestId('day-sizes').textContent(), /Mill Atta.*50 kg × 30/);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('an old (v2.0.1) month file: its rows read and stay as they were when a gate pass is added to it', { skip: LIVE }, async () => {
  const OLD = ['id', 'date', 'type', 'product', 'bags', 'weight_kg', 'rate_per_kg', 'amount', 'party', 'note', 'created_at', 'atta_kg', 'maida_kg', 'suji_kg', 'dalia_kg', 'chokar_kg', 'updated_at'];
  const old = '\uFEFF' + OLD.join(',') + '\r\n'
    + `o1,${TODAY},WHEAT_IN,,10,500,25,12500,Supplier A,,${TODAY}T08:00:00.000Z,,,,,,\r\n`
    + `o2,${TODAY},PRODUCTION,,10,500,,,,,${TODAY}T09:00:00.000Z,400,20,10,0,50,\r\n`;
  const { ctx, page } = await start({ [`${MONTH}.csv`]: old });
  await fillPass(page, { items: [['Mill Atta', '4', '50', '1500']] });
  await form(page).getByRole('button', { name: 'Save gate pass' }).click();
  await toastIs(page, 'Saved');
  const rows = Csv.parseMonth(await read(page, `${MONTH}.csv`));
  const before = Csv.parseMonth(old);
  assert.deepEqual(rows.slice(0, 2), before, 'the old rows are unchanged');
  assert.equal(rows[2].type, 'GATE_PASS');
  // The old file is in the backup byte for byte.
  const [bk] = await list(page, 'backups');
  assert.equal(await read(page, `backups/${bk}`), old);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});
