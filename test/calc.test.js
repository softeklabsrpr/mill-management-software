import test from 'node:test';
import assert from 'node:assert/strict';
import Calc from '../js/calc.js';

// Build a saved row the way the app does (checks run against the rows saved so far).
let seq = 0;
function entry(input, allRows = []) {
  const { row, error } = Calc.buildEntry(input, allRows);
  if (error) throw new Error(error);
  seq++;
  return { ...row, id: 'id' + seq, created_at: '2026-12-05T00:00:' + String(seq % 60).padStart(2, '0') + '.000Z' };
}
// Add entries one by one, each checked against the earlier ones.
function ledger(inputs) {
  const rows = [];
  for (const i of inputs) rows.push(entry(i, rows));
  return rows;
}
const err = (input, rows = []) => Calc.buildEntry(input, rows).errors;
const D = '2026-12-05';
const wheat = (x) => ({ type: 'WHEAT_IN', date: D, bags: '10', weight_kg: '500', rate_per_kg: '25', ...x });
const prod = (x) => ({ type: 'PRODUCTION', date: D, bags: '8', weight_kg: '400', atta_kg: '300', chokar_kg: '60', ...x });

test('wheat bought: bags must be a whole number above 0, weight above 0', () => {
  for (const bags of ['0', '-3', '2.5', '', 'abc']) assert.ok(err(wheat({ bags })).bags, `bags=${bags}`);
  assert.match(err(wheat({ bags: '2.5' })).bags, /whole/);
  for (const weight_kg of ['0', '-1', '', 'x']) assert.ok(err(wheat({ weight_kg })).weight_kg, `kg=${weight_kg}`);
  assert.deepEqual(err(wheat()), {});
});

test('wheat bought: rate per kg works out the total', () => {
  const r = entry(wheat({ bags: '4', weight_kg: '200.5', rate_per_kg: '26', party: '  Supplier A ' }));
  assert.equal(r.amount, '5213');
  assert.equal(r.rate_per_kg, '26');
  assert.equal(r.party, 'Supplier A');
  assert.equal(r.atta_kg, '', 'product columns stay empty for other types');
});

test('wheat bought: total price works out the rate (2 decimals)', () => {
  const r = entry(wheat({ weight_kg: '300', rate_per_kg: '', amount: '7700', price_by: 'total' }));
  assert.equal(r.amount, '7700');
  assert.equal(r.rate_per_kg, '25.67');
  // Without price_by, whichever one is filled is used.
  assert.equal(entry(wheat({ rate_per_kg: '', amount: '12500' })).rate_per_kg, '25');
});

test('wheat bought: a price is required, and it must be above 0', () => {
  assert.match(err(wheat({ rate_per_kg: '' })).rate_per_kg, /required/);
  assert.match(err(wheat({ rate_per_kg: '0' })).rate_per_kg, /more than 0/);
  assert.match(err(wheat({ rate_per_kg: '-2' })).rate_per_kg, /more than 0/);
  assert.match(err(wheat({ price_by: 'total', amount: '' })).amount, /required/);
  assert.match(err(wheat({ price_by: 'total', amount: '0' })).amount, /more than 0/);
});

test('date and type are checked; product sales are turned off', () => {
  assert.ok(err(wheat({ date: '2026-02-30' })).date);
  assert.ok(err(wheat({ date: '' })).date);
  assert.match(Calc.buildEntry({ type: 'NOPE', date: D }).error, /type/);
  assert.match(Calc.buildEntry({ type: 'SOLD', date: D, product: 'Atta', weight_kg: '1', rate_per_kg: '1' }).error, /turned off/);
});

test('production: one row with processed bags/kg and kg of each product', () => {
  const stock = ledger([wheat({ bags: '20', weight_kg: '1000' })]);
  const r = entry(prod({ maida_kg: '20.5', suji_kg: '', dalia_kg: '0' }), stock);
  assert.equal(r.type, 'PRODUCTION');
  assert.deepEqual([r.bags, r.weight_kg, r.atta_kg, r.maida_kg, r.suji_kg, r.dalia_kg, r.chokar_kg], ['8', '400', '300', '20.5', '0', '0', '60']);
  assert.equal(r.amount, '');
  assert.equal(r.rate_per_kg, '');
  assert.deepEqual(Calc.productionTotals(r), { productsKg: 380.5, wastageKg: 19.5, yieldPct: 95.13 });
  assert.deepEqual(Calc.buildEntry(prod(), stock).warnings, []);
});

test('production: rejects zero/negative wheat and products, and needs one product', () => {
  for (const bags of ['0', '-1', '1.5', '']) assert.ok(err(prod({ bags })).bags, `bags=${bags}`);
  for (const weight_kg of ['0', '-5', '']) assert.ok(err(prod({ weight_kg })).weight_kg, `kg=${weight_kg}`);
  assert.match(err(prod({ maida_kg: '-1' })).maida_kg, /0 or more/);
  assert.match(err(prod({ atta_kg: '', chokar_kg: '0' })).products, /at least one/);
});

test('production: products total more than wheat processed is an error', () => {
  const e = err(prod({ weight_kg: '350', atta_kg: '300', chokar_kg: '60' }));
  assert.match(e.products, /360 kg.*more than.*350 kg/);
  assert.deepEqual(err(prod({ weight_kg: '360', atta_kg: '300', chokar_kg: '60' })), {}, 'equal is fine');
});

test('production: warns (does not block) when it uses more wheat than in stock', () => {
  const rows = ledger([wheat({ bags: '5', weight_kg: '250' })]);
  const res = Calc.buildEntry(prod({ bags: '8', weight_kg: '400' }), rows);
  assert.equal(res.error, null);
  assert.ok(res.row);
  assert.equal(res.warnings.length, 2);
  assert.match(res.warnings[0], /5 bags/);
  assert.match(res.warnings[1], /250 kg/);
  assert.equal(Calc.buildEntry(prod({ bags: '5', weight_kg: '250', atta_kg: '200' }), rows).warnings.length, 0);
});

test('empty bags in hand across two months, with sold and discarded', () => {
  const rows = ledger([
    wheat({ date: '2026-11-10', bags: '100', weight_kg: '5000' }),
    prod({ date: '2026-11-10', bags: '30', weight_kg: '1500', atta_kg: '1200', chokar_kg: '200' }),
    { type: 'EMPTY_BAGS_SOLD', date: '2026-11-20', bags: '10', rate_per_bag: '7.5', party: 'Buyer A' },
    { type: 'EMPTY_BAGS_DISCARDED', date: '2026-11-25', bags: '2', note: 'torn' },
    prod({ date: '2026-12-02', bags: '20', weight_kg: '1000', atta_kg: '800', chokar_kg: '150' }),
    { type: 'EMPTY_BAGS_SOLD', date: '2026-12-03', bags: '15', amount: '120' },
  ]);
  assert.equal(Calc.bagsInHand(rows, '2026-11-30'), 18);
  assert.equal(Calc.bagsInHand(rows), 23);
  assert.equal(Calc.bagsInHand(rows, '2026-12-02'), 38);
  const sold = rows[2], discarded = rows[3], soldByTotal = rows[5];
  assert.equal(sold.amount, '75');
  assert.equal(sold.rate_per_kg, '', 'rate per bag is not stored in rate_per_kg (D-028)');
  assert.equal(soldByTotal.amount, '120');
  assert.equal(discarded.note, 'torn');
  assert.equal(discarded.amount, '');
  assert.deepEqual(Calc.wheatStock(rows), { bags: 50, kg: 2500 });
  assert.deepEqual(Calc.wheatStock(rows, '2026-11-30'), { bags: 70, kg: 3500 });

  // Selling or discarding more than in hand is refused; exactly all of them is fine.
  assert.match(err({ type: 'EMPTY_BAGS_SOLD', date: D, bags: '24', rate_per_bag: '5' }, rows).bags, /Only 23/);
  assert.match(err({ type: 'EMPTY_BAGS_DISCARDED', date: D, bags: '24' }, rows).bags, /Only 23/);
  assert.deepEqual(err({ type: 'EMPTY_BAGS_SOLD', date: D, bags: '23', rate_per_bag: '5' }, rows), {});
  assert.match(err({ type: 'EMPTY_BAGS_SOLD', date: D, bags: '1', rate_per_bag: '5' }, []).bags, /Only 0/);
});

test('empty bags: count whole above 0, price per bag OR total', () => {
  const rows = ledger([wheat({ bags: '50', weight_kg: '2500' }), prod({ bags: '40', weight_kg: '2000', atta_kg: '1500' })]);
  for (const bags of ['0', '-1', '1.5', '']) {
    assert.ok(err({ type: 'EMPTY_BAGS_SOLD', date: D, bags, rate_per_bag: '5' }, rows).bags, `sold bags=${bags}`);
    assert.ok(err({ type: 'EMPTY_BAGS_DISCARDED', date: D, bags }, rows).bags, `discarded bags=${bags}`);
  }
  assert.match(err({ type: 'EMPTY_BAGS_SOLD', date: D, bags: '4' }, rows).rate_per_bag, /required/);
  assert.match(err({ type: 'EMPTY_BAGS_SOLD', date: D, bags: '4', price_by: 'total', amount: '-3' }, rows).amount, /more than 0/);
  assert.equal(entry({ type: 'EMPTY_BAGS_SOLD', date: D, bags: '4', rate_per_bag: '6.25' }, rows).amount, '25');
  assert.equal(entry({ type: 'EMPTY_BAGS_SOLD', date: D, bags: '3', price_by: 'total', amount: '20' }, rows).amount, '20');
  assert.equal(entry({ type: 'EMPTY_BAGS_DISCARDED', date: D, bags: '3' }, rows).party, '');
});

test('summary numbers for a day', () => {
  const rows = ledger([
    wheat({ bags: '10', weight_kg: '500', rate_per_kg: '25' }),
    wheat({ bags: '4', weight_kg: '200.5', rate_per_kg: '26' }),
    prod({ bags: '8', weight_kg: '400', atta_kg: '300', maida_kg: '20', chokar_kg: '60' }),
    { type: 'EMPTY_BAGS_SOLD', date: D, bags: '5', rate_per_bag: '7.5' },
    { type: 'EMPTY_BAGS_DISCARDED', date: D, bags: '1' },
  ]);
  const s = Calc.summarize(rows);
  assert.deepEqual(s.wheatIn, { bags: 14, kg: 700.5, amount: 17713 });
  assert.deepEqual(s.processed, { bags: 8, kg: 400 });
  assert.deepEqual(s.produced, { byProduct: { Atta: 300, Maida: 20, 'Maida 2nd': 0, Suji: 0, Dalia: 0, Chokar: 60, 'Chokar fine': 0 }, totalKg: 380 });
  assert.equal(s.wastageKg, 20);
  assert.equal(s.yieldPct, 95);
  assert.deepEqual(s.emptyBagsSold, { bags: 5, amount: 37.5 });
  assert.deepEqual(s.emptyBagsDiscarded, { bags: 1 });
  assert.equal(Calc.bagsInHand(rows), 2);
  assert.deepEqual(Calc.wheatStock(rows), { bags: 6, kg: 300.5 });
});

test('old SOLD/PROCESSED/PRODUCED rows from a CSV are left out of every sum', () => {
  const old = [
    { type: 'SOLD', date: D, product: 'Atta', weight_kg: '100', rate_per_kg: '35', amount: '3500' },
    { type: 'PROCESSED', date: D, bags: '9', weight_kg: '450' },
    { type: 'PRODUCED', date: D, product: 'Atta', weight_kg: '300' },
  ];
  const s = Calc.summarize(old);
  assert.equal(s.processed.kg, 0);
  assert.equal(s.produced.totalKg, 0);
  assert.equal(s.wheatIn.amount, 0);
  assert.equal(Calc.bagsInHand(old), 0);
  assert.deepEqual(Calc.wheatStock(old), { bags: 0, kg: 0 });
  assert.equal(Calc.typeLabel('SOLD'), 'Product sold (hidden)');
  assert.equal(Calc.typeLabel('WEIRD'), 'WEIRD');
});

test('empty summary is all zeros', () => {
  const s = Calc.summarize([]);
  assert.equal(s.wheatIn.amount, 0);
  assert.equal(s.produced.totalKg, 0);
  assert.equal(s.wastageKg, 0);
  assert.equal(s.yieldPct, 0);
});

test('a busy month: 50 entries a day for 30 days', () => {
  const rows = [];
  for (let d = 1; d <= 30; d++) {
    const date = `2026-11-${String(d).padStart(2, '0')}`;
    // 46 wheat purchases, 1 production, 2 bag sales, 1 discard = 50 entries.
    for (let i = 0; i < 46; i++) rows.push(entry({ type: 'WHEAT_IN', date, bags: '1', weight_kg: '50', rate_per_kg: '25.5' }, rows));
    rows.push(entry({ type: 'PRODUCTION', date, bags: '40', weight_kg: '2000', atta_kg: '1500', maida_kg: '200', suji_kg: '100', dalia_kg: '50', chokar_kg: '130' }, rows));
    rows.push(entry({ type: 'EMPTY_BAGS_SOLD', date, bags: '15', rate_per_bag: '6' }, rows));
    rows.push(entry({ type: 'EMPTY_BAGS_SOLD', date, bags: '15', price_by: 'total', amount: '100' }, rows));
    rows.push(entry({ type: 'EMPTY_BAGS_DISCARDED', date, bags: '2', note: 'torn' }, rows));
  }
  assert.equal(rows.length, 1500);
  const s = Calc.summarize(rows);
  assert.deepEqual(s.wheatIn, { bags: 1380, kg: 69000, amount: 1759500 });
  assert.deepEqual(s.processed, { bags: 1200, kg: 60000 });
  assert.equal(s.produced.totalKg, 59400);
  assert.equal(s.produced.byProduct.Atta, 45000);
  assert.equal(s.wastageKg, 600);
  assert.equal(s.yieldPct, 99);
  assert.deepEqual(s.emptyBagsSold, { bags: 900, amount: 5700 });
  assert.equal(s.emptyBagsDiscarded.bags, 60);
  assert.equal(Calc.bagsInHand(rows), 240);
  assert.deepEqual(Calc.wheatStock(rows), { bags: 180, kg: 9000 });
  const day15 = Calc.summarize(rows.filter((r) => r.date === '2026-11-15'));
  assert.equal(day15.wheatIn.bags, 46);
  assert.equal(day15.processed.bags, 40);
});

test('summary reads numbers stored as CSV strings', () => {
  const s = Calc.summarize([{ type: 'WHEAT_IN', bags: '3', weight_kg: '0.1', amount: '0.2' }, { type: 'WHEAT_IN', bags: '', weight_kg: '0.2', amount: '0.1' }]);
  assert.deepEqual(s.wheatIn, { bags: 3, kg: 0.3, amount: 0.3 });
});

test('newest first sorting and month helpers', () => {
  const rows = [
    { date: '2026-11-30', created_at: '2026-12-01T10:00:00Z' },
    { date: '2026-12-01', created_at: '2026-12-01T09:00:00Z' },
    { date: '2026-12-01', created_at: '2026-12-01T11:00:00Z' },
  ];
  assert.deepEqual(Calc.sortNewestFirst(rows).map((r) => r.created_at), ['2026-12-01T11:00:00Z', '2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z']);
  assert.equal(Calc.monthOf('2026-12-05'), '2026-12');
  assert.equal(Calc.lastDayOfMonth('2026-02'), '2026-02-28');
  assert.equal(Calc.lastDayOfMonth('2028-02'), '2028-02-29');
  assert.equal(Calc.prevMonth('2026-01'), '2025-12');
  assert.equal(Calc.localDate(new Date(2026, 0, 9)), '2026-01-09');
  // New columns only ever go at the end (D-036): v0.2.0 positions stay, then updated_at (D-038), then v2.1.0's (D-050, D-051).
  assert.equal(Calc.COLUMNS.slice(0, 16).join(','), 'id,date,type,product,bags,weight_kg,rate_per_kg,amount,party,note,created_at,atta_kg,maida_kg,suji_kg,dalia_kg,chokar_kg');
  assert.equal(Calc.COLUMNS[16], 'updated_at');
  assert.equal(Calc.COLUMNS.slice(17).join(','), 'maida2_kg,chokar_fine_kg,pass_no,vehicle,driver,order_no,invoice_no,broker,filling_kg,rate_per_bag,kanta_kg');
});

test('editing: the edited row is left out of the bags-in-hand and stock checks', () => {
  const rows = [
    { id: 'w', date: '2026-12-01', type: 'WHEAT_IN', bags: '20', weight_kg: '1000' },
    { id: 'p', date: '2026-12-01', type: 'PRODUCTION', bags: '15', weight_kg: '750', atta_kg: '700' },
    { id: 's', date: '2026-12-02', type: 'EMPTY_BAGS_SOLD', bags: '10', amount: '50' },
  ];
  assert.equal(Calc.bagsInHand(rows), 5);
  const sale = (bags) => ({ type: 'EMPTY_BAGS_SOLD', date: '2026-12-02', bags, price_by: 'total', amount: '60' });
  // A sale of 10 with 5 in hand may become up to 15 while it is edited, not 16.
  assert.equal(Calc.buildEntry(sale('15'), rows, 's').error, null);
  assert.equal(Calc.buildEntry(sale('16'), rows, 's').errors.bags, 'Only 15 empty bags in hand.');
  // As a new entry the same count is refused.
  assert.equal(Calc.buildEntry(sale('15'), rows).errors.bags, 'Only 5 empty bags in hand.');
  // Production edit: stock without this entry is 20 bags / 1000 kg, so 18 bags warns nothing.
  const prod = { type: 'PRODUCTION', date: '2026-12-01', bags: '18', weight_kg: '900', atta_kg: '800' };
  assert.deepEqual(Calc.buildEntry(prod, rows, 'p').warnings, []);
  assert.equal(Calc.buildEntry(prod, rows).warnings.length, 2);
});

test('editing: inputFromRow gives back the saved row; old types cannot be edited', () => {
  const others = [{ id: 'w0', date: '2026-12-01', type: 'WHEAT_IN', bags: '50', weight_kg: '2500' },
    { id: 'p0', date: '2026-12-01', type: 'PRODUCTION', bags: '40', weight_kg: '2000', atta_kg: '1800' }];
  const inputs = [
    { type: 'WHEAT_IN', date: '2026-12-03', bags: '3', weight_kg: '150', price_by: 'rate', rate_per_kg: '25.5', party: 'Supplier A', note: 'n' },
    { type: 'WHEAT_IN', date: '2026-12-03', bags: '3', weight_kg: '7', price_by: 'total', amount: '100' }, // rate 14.29 × 7 ≠ 100
    { type: 'PRODUCTION', date: '2026-12-03', bags: '4', weight_kg: '200', atta_kg: '150', chokar_kg: '30' },
    { type: 'EMPTY_BAGS_SOLD', date: '2026-12-03', bags: '3', price_by: 'total', amount: '10' },
    { type: 'EMPTY_BAGS_SOLD', date: '2026-12-03', bags: '4', price_by: 'rate', rate_per_bag: '6' },
    { type: 'EMPTY_BAGS_DISCARDED', date: '2026-12-03', bags: '2', note: 'torn' },
  ];
  for (const input of inputs) {
    const saved = { ...Calc.buildEntry(input, others).row, id: 'x', created_at: 't' };
    const back = Calc.buildEntry(Calc.inputFromRow(saved), [...others, saved], 'x');
    assert.equal(back.error, null, JSON.stringify(input));
    assert.deepEqual({ ...back.row, id: 'x', created_at: 't' }, saved, JSON.stringify(input));
  }
  assert.equal(Calc.canEdit({ id: 'a', type: 'WHEAT_IN' }), true);
  for (const t of ['SOLD', 'PROCESSED', 'PRODUCED']) assert.equal(Calc.canEdit({ id: 'a', type: t }), false);
});

test('dailySummary: one line per date, newest first, all three types on one day', () => {
  const rows = ledger([
    { type: 'WHEAT_IN', date: '2026-12-01', bags: '10', weight_kg: '500', rate_per_kg: '25' },
    { type: 'WHEAT_IN', date: '2026-12-02', bags: '2', weight_kg: '100', price_by: 'total', amount: '2600' },
    { type: 'PRODUCTION', date: '2026-12-02', bags: '4', weight_kg: '200', atta_kg: '150', chokar_kg: '30.5' },
    { type: 'PRODUCTION', date: '2026-12-02', bags: '1', weight_kg: '50', suji_kg: '40' },
    { type: 'EMPTY_BAGS_SOLD', date: '2026-12-02', bags: '3', rate_per_bag: '6' },
    { type: 'EMPTY_BAGS_DISCARDED', date: '2026-12-02', bags: '1', note: 'torn' },
  ]);
  const { days, total, oldRows } = Calc.dailySummary(rows);
  assert.deepEqual(days.map((d) => d.date), ['2026-12-02', '2026-12-01']);
  assert.deepEqual(days[0], {
    date: '2026-12-02', entries: 5,
    wheat_bags: 2, wheat_kg: 100, wheat_amount: 2600,
    prod_bags: 5, prod_kg: 250, atta_kg: 150, maida_kg: 0, maida2_kg: 0, suji_kg: 40, dalia_kg: 0, chokar_kg: 30.5, chokar_fine_kg: 0,
    products_kg: 220.5, wastage_kg: 29.5, yield_pct: 88.2,
    bags_sold: 3, bags_sold_amount: 18, bags_discarded: 1,
    gp_passes: 0, gp_bags: 0, gp_kg: 0, gp_amount: 0,
  });
  // A day with only wheat bought: every other number is 0 (shown the same way in every group).
  assert.equal(days[1].wheat_amount, 12500);
  assert.equal(days[1].prod_kg + days[1].products_kg + days[1].bags_sold + days[1].bags_discarded, 0);
  assert.equal(total.entries, 6);
  assert.equal(total.wheat_bags, 12);
  assert.equal(total.wheat_amount, 15100);
  assert.equal(total.products_kg, 220.5);
  assert.deepEqual(oldRows, []);
});

test('dailySummary: no rows gives no days and a zero total', () => {
  const { days, total, oldRows } = Calc.dailySummary([]);
  assert.deepEqual(days, []);
  assert.deepEqual(oldRows, []);
  for (const [k, v] of Object.entries(total)) assert.equal(v, 0, k);
});

test('dailySummary: old SOLD/PROCESSED/PRODUCED rows are left out of the days and totals, but returned', () => {
  const rows = [
    { id: 'w', date: '2026-11-03', type: 'WHEAT_IN', bags: '5', weight_kg: '250', amount: '6250', created_at: 'a' },
    { id: 's', date: '2026-11-03', type: 'SOLD', product: 'Atta', weight_kg: '20', amount: '700', created_at: 'b' },
    { id: 'p', date: '2026-11-04', type: 'PROCESSED', bags: '2', weight_kg: '100', created_at: 'c' },
    { id: 'q', date: '2026-11-04', type: 'PRODUCED', product: 'Atta', weight_kg: '90', created_at: 'd' },
  ];
  const { days, total, oldRows } = Calc.dailySummary(rows);
  assert.deepEqual(days.map((d) => [d.date, d.entries]), [['2026-11-03', 1]]); // 04 has only old rows
  assert.equal(days[0].wheat_amount, 6250);
  assert.equal(total.entries, 1);
  assert.equal(total.prod_kg, 0);
  assert.equal(total.atta_kg, 0);
  assert.deepEqual(oldRows.map((r) => r.id), ['q', 'p', 's']);
});

test('changedFields lists only real changes; 0 and blank are the same in number columns', () => {
  const a = { type: 'PRODUCTION', bags: '3', weight_kg: '150', atta_kg: '120', maida_kg: '0', note: '' };
  assert.deepEqual(Calc.changedFields(a, { ...a, maida_kg: '', weight_kg: '150.0' }), []);
  assert.deepEqual(Calc.changedFields(a, { ...a, bags: '4', note: 'late' }).map((c) => [c.label, c.before, c.after]), [['Bags', '3', '4'], ['Note', '', 'late']]);
  assert.equal(Calc.describeFields(a), 'Bags 3; Kg 150; Atta kg 120');
});
