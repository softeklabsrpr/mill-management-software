// Gate passes (D-051), product stock in kg and in bags by size and its corrections (D-052, D-057), and
// product shares (D-050). Rules in js/calc.js, saving in js/store.js on an in-memory folder. Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import Calc from '../js/calc.js';
import Csv from '../js/csv.js';
import { FakeDir } from './fake-fs.js';
import { createStore, readMonth, readLog } from '../js/store.js';

const D = '2026-12-10';
const pass = (x = {}) => ({
  date: D, pass_no: '101', party: 'Party A Traders', vehicle: 'XX-01-AB-1234', driver: 'Driver A', order_no: '55', invoice_no: '', broker: 'Broker A',
  kanta_kg: '1520', note: '',
  items: [{ product: 'atta ', bags: '20', filling_kg: '50', rate_per_bag: '1500' }, { product: 'Chokar', bags: '10', filling_kg: '45', rate_per_bag: '' }, {}],
  ...x,
});
// A v2 whole-day production row (kg only) and a v3 hour (bags by size).
const prodRow = { id: 'p', date: '2026-12-09', type: 'PRODUCTION', bags: '40', weight_kg: '2000', atta_kg: '1500', maida2_kg: '100', chokar_kg: '300', chokar_fine_kg: '50' };
const hourRow = Calc.buildEntry({ type: 'PRODUCTION_HOUR', date: '2026-12-09', hour: '08:00', 'bags.atta.50': '24', 'bags.chokar.45': '4' }).row;

function setup() {
  const dir = new FakeDir();
  let t = new Date(2026, 11, 19, 9, 0, 0).getTime();
  return { dir, store: createStore(dir, { now: () => new Date((t += 60e3)) }) };
}

test('gate pass: weight = bags × filling, amount = bags × rate per bag, rate per kg worked out; blank lines skipped', () => {
  const r = Calc.buildGatePass(pass(), [prodRow, hourRow]);
  assert.equal(r.error, null);
  assert.equal(r.rows.length, 2);
  const [a, c] = r.rows;
  assert.deepEqual([a.type, a.pass_no, a.product, a.bags, a.filling_kg, a.weight_kg, a.rate_per_bag, a.rate_per_kg, a.amount], ['GATE_PASS', '101', 'Mill Atta', '20', '50', '1000', '1500', '30', '30000']);
  assert.deepEqual([c.product, c.weight_kg, c.rate_per_bag, c.amount], ['Choker Mota', '450', '', ''], 'an old product name is saved under its v3 name');
  for (const row of r.rows) assert.deepEqual([row.party, row.vehicle, row.driver, row.order_no, row.broker, row.kanta_kg], ['Party A Traders', 'XX-01-AB-1234', 'Driver A', '55', 'Broker A', '1520']);
  assert.deepEqual(r.totals, { bags: 30, kg: 1450, amount: 30000 });
  assert.deepEqual(r.warnings, ['Only 4 bags of Choker Mota 45 kg in stock; this pass sends 10.'], 'over stock (by bag size) warns, does not block');
});

test('gate pass: checks party, number, items; a used number is refused except for the pass being edited', () => {
  const e = (x, rows = []) => Calc.buildGatePass(pass(x), rows).errors;
  assert.match(e({ party: ' ' }).party, /required/);
  assert.match(e({ pass_no: '0' }).pass_no, /more than 0/);
  assert.match(e({ pass_no: '1.5' }).pass_no, /whole/);
  assert.match(e({ items: [{}, {}] }).items, /at least one item/);
  assert.match(e({ items: [{ product: '', bags: '2', filling_kg: '50' }] })['items.0.product'], /required/);
  assert.match(e({ items: [{ product: 'Mill Atta', bags: '2.5', filling_kg: '50' }] })['items.0.bags'], /whole/);
  assert.match(e({ items: [{ product: 'Mill Atta', bags: '2', filling_kg: '' }] })['items.0.filling_kg'], /required/);
  assert.match(e({ items: [{ product: 'Mill Atta', bags: '2', filling_kg: '50', rate_per_bag: '-1' }] })['items.0.rate_per_bag'], /0 or more/);
  assert.match(e({ kanta_kg: '-5' }).kanta_kg, /0 or more/);
  const saved = Calc.buildGatePass(pass(), []).rows;
  assert.match(e({}, saved).pass_no, /already saved/);
  assert.equal(Calc.buildGatePass(pass(), saved, '101').error, null, 'editing keeps its own number');
  assert.equal(Calc.nextPassNo(saved), 102);
  assert.equal(Calc.nextPassNo([]), 1);
});

test('product stock: made + corrections − sent out, in kg and in bags of each size; a pass over stock warns but is allowed', () => {
  const adjOld = { id: 'a', date: '2026-12-01', type: 'STOCK_ADJUST', atta_kg: '200', maida_kg: '-10' }; // v2.1: kg only
  const adj = Calc.buildEntry({ type: 'STOCK_ADJUST', date: '2026-12-02', 'bags.atta.50': '4', 'bags.atta.10': '-1' }).row;
  const rows = [prodRow, hourRow, adjOld, adj];
  const out = Calc.buildGatePass(pass(), rows).rows;
  const s = Calc.productStock([...rows, ...out]);
  assert.deepEqual(s, { 'Maida 1st': -10, 'Maida 2nd': 100, 'Suji Moti': 0, 'Suji Barik': 0, 'Choker Mota': 30, 'Choker Fine': 50, 'Mill Atta': 2090, 'Chakki Atta': 0, Dalia: 0 });
  assert.deepEqual(Calc.productStock([...rows, ...out], '2026-12-05'), { 'Maida 1st': -10, 'Maida 2nd': 0, 'Suji Moti': 0, 'Suji Barik': 0, 'Choker Mota': 0, 'Choker Fine': 0, 'Mill Atta': 390, 'Chakki Atta': 0, Dalia: 0 });
  // Bags by size: only the hour and the bag correction have sizes; the pass's lines take theirs off.
  assert.deepEqual(Calc.bagStock([...rows, ...out]), { 'Mill Atta': { 50: 8, 10: -1 }, 'Choker Mota': { 45: -6 } });
  const w = Calc.buildGatePass(pass({ items: [{ product: 'Mill Atta', bags: '28', filling_kg: '50' }, { product: 'Cattle feed', bags: '9', filling_kg: '40' }] }), rows);
  assert.equal(w.error, null);
  assert.deepEqual(w.warnings, [], 'exactly the stock is fine; other goods are not in the stock');
  assert.deepEqual(Calc.buildGatePass(pass({ items: [{ product: 'atta', bags: '29', filling_kg: '50' }] }), rows).warnings, ['Only 28 bags of Mill Atta 50 kg in stock; this pass sends 29.']);
});

test('stock correction: bags of each size, a minus takes off, one must be non-zero; it is not production', () => {
  const ok = Calc.buildEntry({ type: 'STOCK_ADJUST', date: D, 'bags.atta.50': '-1', 'bags.suji.25': '3', note: 'stock count' });
  assert.equal(ok.error, null);
  assert.deepEqual([ok.row.atta_kg, ok.row.suji_kg, ok.row.maida_kg, ok.row.bags_by_size, ok.row.note], ['-50', '75', '0', 'suji 25x3; atta 50x-1', 'stock count']);
  assert.match(Calc.buildEntry({ type: 'STOCK_ADJUST', date: D }).errors.products, /at least one/);
  assert.match(Calc.buildEntry({ type: 'STOCK_ADJUST', date: D, 'bags.atta.50': 'x' }).errors['bags.atta.50'], /whole/);
  assert.equal(Calc.summarize([{ ...ok.row }]).produced.totalKg, 0);
  const back = Calc.buildEntry(Calc.inputFromRow({ ...ok.row, id: 'x' }), [], 'x');
  assert.deepEqual(back.row, ok.row);
  assert.match(Calc.buildEntry({ type: 'GATE_PASS', date: D }).error, /Gate pass page/);
});

test('shares: each product\'s share of the products total adds up to 100; old and new rows count alike', () => {
  const s = Calc.summarize([prodRow, hourRow]);
  assert.deepEqual(s.produced.byProduct, { 'Maida 1st': 0, 'Maida 2nd': 100, 'Suji Moti': 0, 'Suji Barik': 0, 'Choker Mota': 480, 'Choker Fine': 50, 'Mill Atta': 2700, 'Chakki Atta': 0, Dalia: 0 });
  const sh = Calc.productShares(s.produced.byProduct);
  assert.equal(sh['Mill Atta'], 81.08);
  assert.ok(Math.abs(Object.values(sh).reduce((a, b) => a + b, 0) - 100) < 0.05, 'shares add up to 100 (each rounded to 2 decimals)');
  assert.deepEqual(Calc.productShares({}), Object.fromEntries(Calc.PRODUCTS.map((p) => [p, 0])));
});

test('summaries: a day counts its gate passes (passes, bags, kg, ₹)', () => {
  const rows = [...Calc.buildGatePass(pass(), []).rows, ...Calc.buildGatePass(pass({ pass_no: '102', items: [{ product: 'Suji Moti', bags: '5', filling_kg: '25', rate_per_bag: '900' }] }), []).rows];
  const d = Calc.dailySummary(rows).days[0];
  assert.deepEqual([d.gp_passes, d.gp_bags, d.gp_kg, d.gp_amount, d.entries], [2, 35, 1575, 34500, 3]);
  const g = Calc.gatePasses(rows);
  assert.deepEqual(g.map((p) => [p.pass_no, p.items.length, p.bags, p.kg, p.amount]), [['102', 1, 5, 125, 4500], ['101', 2, 30, 1450, 30000]]);
});

test('an old (v2.0.1) month file reads with the new columns blank and keeps its rows when saved again', () => {
  const OLD = ['id', 'date', 'type', 'product', 'bags', 'weight_kg', 'rate_per_kg', 'amount', 'party', 'note', 'created_at', 'atta_kg', 'maida_kg', 'suji_kg', 'dalia_kg', 'chokar_kg', 'updated_at'];
  const text = '\uFEFF' + OLD.join(',') + '\r\n' + 'x1,2026-12-01,PRODUCTION,,4,200,,,,,t,150,10,,,30,\r\n';
  const rows = Csv.parseMonth(text);
  assert.equal(rows[0].maida2_kg, '');
  assert.equal(rows[0].pass_no, '');
  assert.equal(Calc.productionTotals(rows[0]).productsKg, 190);
  const again = Csv.parseMonth(Csv.toCsv(rows));
  assert.deepEqual(again, rows);
});

test('store: a gate pass saves as one change (one backup, one Undo), edits in place, deletes as a whole', async () => {
  const { dir, store } = setup();
  const lines = await store.saveGatePass(pass());
  assert.equal(lines.length, 2);
  let rows = await readMonth(dir, '2026-12');
  assert.equal(rows.length, 2);
  assert.equal(dir.entries.get('backups').names().length, 1);
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(dir.entries.get('2026-12.csv').bytes);
  assert.ok(text.startsWith('\uFEFF' + Calc.COLUMNS.join(',') + '\r\n'), 'BOM + full header');
  assert.ok(!/[^\r]\n/.test(text), 'CRLF only');
  await assert.rejects(store.saveGatePass(pass()), /already saved/);

  // Edit: one line changed, one removed, one added; ids kept where a line stays; date locked.
  await assert.rejects(store.saveGatePass({ ...pass(), date: '2026-12-11' }, { date: D, pass_no: '101' }), /date/);
  const edited = await store.saveGatePass(pass({ party: 'Party B Stores', items: [{ product: 'Mill Atta', bags: '18', filling_kg: '50', rate_per_bag: '1500' }, { product: 'Maida', bags: '4', filling_kg: '50', rate_per_bag: '1700' }] }), { date: D, pass_no: '101' });
  rows = await readMonth(dir, '2026-12');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].id, lines[0].id);
  assert.equal(rows[1].id, lines[1].id);
  assert.deepEqual(rows.map((r) => [r.party, r.product, r.bags, r.amount]), [['Party B Stores', 'Mill Atta', '18', '27000'], ['Party B Stores', 'Maida 1st', '4', '6800']]);
  assert.ok(edited.every((r) => r.updated_at));
  const log = await readLog(dir);
  assert.ok(log.some((l) => l.action === 'edit' && /Bags: 20 → 18/.test(l.what)), 'the log has before -> after');

  // Undo puts the first version back.
  assert.match(await store.undo(), /^edit Gate pass 101/);
  rows = await readMonth(dir, '2026-12');
  assert.deepEqual(rows.map((r) => [r.party, r.product, r.bags]), [['Party A Traders', 'Mill Atta', '20'], ['Party A Traders', 'Choker Mota', '10']]);

  // Delete removes every line of the pass, and other rows stay.
  await store.add({ type: 'STOCK_ADJUST', date: D, 'bags.atta.50': '2' });
  assert.equal(await store.removeGatePass(D, '101'), true);
  rows = await readMonth(dir, '2026-12');
  assert.deepEqual(rows.map((r) => r.type), ['STOCK_ADJUST']);
  assert.equal(await store.removeGatePass(D, '101'), false);
  assert.equal(await store.saveGatePass(pass(), { date: D, pass_no: '999' }), null, 'editing a pass that is gone');
});

test('store: a gate pass whose file is locked is not saved and the month is untouched', async () => {
  const { dir, store } = setup();
  await store.add({ type: 'STOCK_ADJUST', date: D, 'bags.atta.50': '2' });
  const before = new TextDecoder('utf-8', { ignoreBOM: true }).decode(dir.entries.get('2026-12.csv').bytes);
  dir.fail = (n) => n === '2026-12.csv' || n === '2026-12.csv.tmp';
  await assert.rejects(store.saveGatePass(pass()), (e) => e.name === 'NoModificationAllowedError');
  dir.fail = null;
  assert.equal(new TextDecoder('utf-8', { ignoreBOM: true }).decode(dir.entries.get('2026-12.csv').bytes), before);
  assert.equal((await store.saveGatePass(pass())).length, 2, 'Try again saves it');
});
