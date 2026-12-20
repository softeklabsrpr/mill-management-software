import test from 'node:test';
import assert from 'node:assert/strict';
import Calc from '../js/calc.js';

// Build a saved row the way the app does (checks run against the rows saved so far).
let seq = 0;
// A v2 whole-day PRODUCTION row (no longer entered, still read and counted) is made as v2 wrote it.
const v2Production = (input) => ({ ...Calc.emptyRow(input), bags: input.bags, weight_kg: input.weight_kg,
  ...Object.fromEntries(['atta_kg', 'maida_kg', 'maida2_kg', 'suji_kg', 'dalia_kg', 'chokar_kg', 'chokar_fine_kg'].map((c) => [c, String(Number(input[c] || 0))])) });
function entry(input, allRows = []) {
  const { row, error } = input.type === 'PRODUCTION' ? { row: v2Production(input) } : Calc.buildEntry(input, allRows);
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
  assert.match(Calc.buildEntry({ type: 'SOLD', date: D, product: 'Mill Atta', weight_kg: '1', rate_per_kg: '1' }).error, /turned off/);
});

const hour = (x) => ({ type: 'PRODUCTION_HOUR', date: D, hour: '06:00', weight_kg: '5000', 'bags.maida.50': '40', 'bags.atta.25': '20', 'bags.chokar.45': '10', ...x });

test('production by the hour: kg = Σ bags × kg per bag; recovery = packed kg ÷ wheat kg (the prototype\'s example)', () => {
  const stock = ledger([wheat({ bags: '200', weight_kg: '10000' })]);
  const r = entry(hour(), stock);
  assert.equal(r.type, 'PRODUCTION_HOUR');
  assert.deepEqual([r.hour, r.bags, r.weight_kg, r.maida_kg, r.atta_kg, r.chokar_kg, r.suji2_kg, r.dalia_kg], ['06:00', '', '5000', '2000', '500', '450', '0', '']);
  assert.equal(r.bags_by_size, 'maida 50x40; chokar 45x10; atta 25x20');
  const t = Calc.productionTotals(r);
  assert.deepEqual({ ...t, shares: undefined }, { productsKg: 2950, bags: 70, shares: undefined, chokerPct: 15.25, wastageKg: 2050, recoveryPct: 59 });
  assert.deepEqual([t.shares['Maida 1st'], t.shares['Mill Atta'], t.shares['Choker Mota']], [67.8, 16.95, 15.25]);
  assert.deepEqual(Calc.buildEntry(hour(), stock).warnings, []);
  // Several sizes of one product add up; the form's "1,000" style numbers are cleaned before this.
  const two = entry(hour({ 'bags.maida.50': '3', 'bags.maida.44': '2', 'bags.maida.33': '1', 'bags.atta.25': '', 'bags.chokar.45': '' }), stock);
  assert.equal(two.maida_kg, '271');
  assert.deepEqual(Calc.parseBags(two.bags_by_size), { 'Maida 1st': { 50: 3, 44: 2, 33: 1 } });
});

test('production by the hour: wheat is optional; with no wheat, recovery and wastage are not worked out', () => {
  const r = entry(hour({ weight_kg: '' }));
  assert.equal(r.weight_kg, '');
  assert.deepEqual({ ...Calc.productionTotals(r), shares: undefined }, { productsKg: 2950, bags: 70, shares: undefined, chokerPct: 15.25, wastageKg: 0, recoveryPct: 0 });
  // A day: wheat entered once for the shift counts for all its hours.
  const day = ledger([wheat({ bags: '200', weight_kg: '10000' }), hour({ hour: '06:00', weight_kg: '6000', bags: '120' }), hour({ hour: '07:00', weight_kg: '' })]);
  const s = Calc.summarize(day);
  assert.deepEqual([s.processed.kg, s.processed.bags, s.produced.totalKg, s.produced.bags, s.produced.hours, s.recoveryPct, s.wastageKg], [6000, 120, 5900, 140, 2, 98.33, 100]);
  assert.deepEqual(s.produced.bySize, { 'Maida 1st': { 50: 80 }, 'Choker Mota': { 45: 20 }, 'Mill Atta': { 25: 40 } });
  assert.equal(Calc.summarize([r]).recoveryPct, 0, 'no wheat that day: no recovery');
  assert.deepEqual(Calc.wheatStock(day), { bags: 80, kg: 4000 });
  assert.equal(Calc.bagsInHand(day), 120, 'each wheat bag used leaves an empty bag');
});

test('production by the hour: checks the hour, the counts, one bag at least, and one entry per date and hour', () => {
  assert.match(err(hour({ hour: '' })).hour, /hour/);
  assert.match(err(hour({ hour: '24:00' })).hour, /hour/);
  assert.match(err(hour({ 'bags.atta.25': '2.5' }))['bags.atta.25'], /whole/);
  assert.match(err(hour({ 'bags.atta.25': '-1' }))['bags.atta.25'], /0 or more/);
  assert.match(err(hour({ weight_kg: '-5' })).weight_kg, /0 or more/);
  assert.match(err(hour({ bags: '1.5' })).bags, /whole/);
  assert.match(err(hour({ 'bags.maida.50': '', 'bags.atta.25': '0', 'bags.chokar.45': '' })).products, /at least one/);
  const saved = [entry(hour())];
  assert.match(err(hour({ 'bags.atta.25': '1' }), saved).hour, /already saved/);
  assert.deepEqual(err(hour({ hour: '07:00' }), saved), {});
  assert.deepEqual(err(hour({ date: '2026-12-06' }), saved), {});
  assert.equal(Calc.buildEntry(hour(), saved, saved[0].id).error, null, 'an edited hour keeps its own hour');
  // Whole-day production (v2) is no longer entered; Dalia is not offered.
  assert.match(Calc.buildEntry({ type: 'PRODUCTION', date: D, bags: '1', weight_kg: '50', atta_kg: '40' }).error, /by the hour/);
  assert.equal(Calc.ACTIVE.some((p) => p.label === 'Dalia'), false);
});

test('production by the hour: warns (does not block) when it uses more wheat than in stock', () => {
  const rows = ledger([wheat({ bags: '5', weight_kg: '250' })]);
  const res = Calc.buildEntry(hour({ bags: '8', weight_kg: '400' }), rows);
  assert.equal(res.error, null);
  assert.equal(res.warnings.length, 2);
  assert.match(res.warnings[0], /5 bags/);
  assert.match(res.warnings[1], /250 kg/);
  assert.equal(Calc.buildEntry(hour({ bags: '', weight_kg: '' }), rows).warnings.length, 0, 'no wheat entered: nothing to check');
});

test('products: the v3.1 list and order, v2 and v3.0 names mapped, one source of truth (D-058)', () => {
  assert.deepEqual(Calc.ACTIVE.map((p) => p.label), ['Maida 1st', 'Maida 2nd', 'Suji Moti', 'Suji Barik', 'Choker Mota', 'Choker Fine', 'Mill Atta', 'Chakki Atta']);
  assert.deepEqual(Calc.CHOKER, ['Choker Mota', 'Choker Fine']);
  for (const [old, now] of [['Maida', 'Maida 1st'], ['Maida IST', 'Maida 1st'], ['chokar', 'Choker Mota'], ['Choker', 'Choker Mota'], ['Chokar fine', 'Choker Fine'],
    [' maida   2ND ', 'Maida 2nd'], ['Suji', 'Suji Moti'], ['Suji 2nd', 'Suji Barik'], ['Atta', 'Mill Atta'], ['chakki atta', 'Chakki Atta'], ['Dalia', 'Dalia']]) assert.equal(Calc.productOf(old), now, old);
  assert.equal(Calc.productOf('Cattle feed'), null);
  assert.equal(Calc.itemName('Chokar'), 'Choker Mota');
  assert.equal(Calc.itemName('PP bardana'), 'PP bardana');
  // Columns never move: the renamed products keep their columns; Chakki Atta is a new one at the end.
  assert.deepEqual(Calc.ACTIVE.map((p) => p.col), ['maida_kg', 'maida2_kg', 'suji_kg', 'suji2_kg', 'chokar_kg', 'chokar_fine_kg', 'atta_kg', 'chakki_atta_kg']);
  assert.deepEqual(Calc.parseBags('atta 25x4 10x2; nope 5x1; suji2 50x1 bad 25x-2'), { 'Mill Atta': { 25: 4, 10: 2 }, 'Suji Barik': { 50: 1, 25: -2 } });
  assert.equal(Calc.formatBags({ 'Mill Atta': { 10: 2, 25: 4 }, 'Suji Moti': { 50: 0 } }), 'atta 25x4 10x2');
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
  assert.deepEqual(s.produced.byProduct, { 'Maida 1st': 20, 'Maida 2nd': 0, 'Suji Moti': 0, 'Suji Barik': 0, 'Choker Mota': 60, 'Choker Fine': 0, 'Mill Atta': 300, 'Chakki Atta': 0, Dalia: 0 });
  assert.equal(s.produced.totalKg, 380);
  assert.equal(s.wastageKg, 20);
  assert.equal(s.recoveryPct, 95);
  assert.deepEqual(s.emptyBagsSold, { bags: 5, amount: 37.5 });
  assert.deepEqual(s.emptyBagsDiscarded, { bags: 1 });
  assert.equal(Calc.bagsInHand(rows), 2);
  assert.deepEqual(Calc.wheatStock(rows), { bags: 6, kg: 300.5 });
});

test('old SOLD/PROCESSED/PRODUCED rows from a CSV are left out of every sum', () => {
  const old = [
    { type: 'SOLD', date: D, product: 'Mill Atta', weight_kg: '100', rate_per_kg: '35', amount: '3500' },
    { type: 'PROCESSED', date: D, bags: '9', weight_kg: '450' },
    { type: 'PRODUCED', date: D, product: 'Mill Atta', weight_kg: '300' },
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
  assert.equal(s.recoveryPct, 0);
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
  assert.equal(s.produced.byProduct['Mill Atta'], 45000);
  assert.equal(s.wastageKg, 600);
  assert.equal(s.recoveryPct, 99);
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
  assert.equal(Calc.COLUMNS.slice(17, 28).join(','), 'maida2_kg,chokar_fine_kg,pass_no,vehicle,driver,order_no,invoice_no,broker,filling_kg,rate_per_bag,kanta_kg');
  assert.equal(Calc.COLUMNS.slice(28).join(','), 'hour,suji2_kg,bags_by_size,chakki_atta_kg', 'v3.0.0 columns (D-054), then v3.1.0\'s (D-058) come last');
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
  const rows2 = rows.map((r) => (r.id === 'p' ? { ...r, type: 'PRODUCTION_HOUR', hour: '06:00' } : r));
  const prod = { type: 'PRODUCTION_HOUR', date: '2026-12-01', hour: '06:00', bags: '18', weight_kg: '900', 'bags.atta.50': '16' };
  assert.deepEqual(Calc.buildEntry(prod, rows2, 'p').warnings, []);
  assert.equal(Calc.buildEntry({ ...prod, hour: '07:00' }, rows2).warnings.length, 2);
});

test('editing: inputFromRow gives back the saved row; old types cannot be edited', () => {
  const others = [{ id: 'w0', date: '2026-12-01', type: 'WHEAT_IN', bags: '50', weight_kg: '2500' },
    { id: 'p0', date: '2026-12-01', type: 'PRODUCTION', bags: '40', weight_kg: '2000', atta_kg: '1800' }];
  const inputs = [
    { type: 'WHEAT_IN', date: '2026-12-03', bags: '3', weight_kg: '150', price_by: 'rate', rate_per_kg: '25.5', party: 'Supplier A', note: 'n' },
    { type: 'WHEAT_IN', date: '2026-12-03', bags: '3', weight_kg: '7', price_by: 'total', amount: '100' }, // rate 14.29 × 7 ≠ 100
    { type: 'PRODUCTION_HOUR', date: '2026-12-03', hour: '09:00', bags: '4', weight_kg: '200', 'bags.atta.25': '6', 'bags.chokar.30': '1', note: 'n' },
    { type: 'PRODUCTION_HOUR', date: '2026-12-03', hour: '10:00', 'bags.maida.44': '2' },
    { type: 'STOCK_ADJUST', date: '2026-12-03', 'bags.atta.10': '-3', 'bags.suji2.50': '2', note: 'count' },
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
  // Old rows, v2's whole-day production and kg-only stock corrections (D-055) can only be deleted.
  for (const t of ['SOLD', 'PROCESSED', 'PRODUCED', 'PRODUCTION', 'STOCK_ADJUST']) assert.equal(Calc.canEdit({ id: 'a', type: t }), false, t);
  assert.equal(Calc.canEdit({ id: 'a', type: 'STOCK_ADJUST', bags_by_size: 'atta 50x1' }), true);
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
    prod_bags: 5, prod_kg: 250, hours: 0, packed_bags: 0, atta_kg: 150, maida_kg: 0, maida2_kg: 0, suji_kg: 40, suji2_kg: 0, dalia_kg: 0, chokar_kg: 30.5, chokar_fine_kg: 0, chakki_atta_kg: 0, choker_pct: 13.83,
    products_kg: 220.5, wastage_kg: 29.5, recovery_pct: 88.2,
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
    { id: 's', date: '2026-11-03', type: 'SOLD', product: 'Mill Atta', weight_kg: '20', amount: '700', created_at: 'b' },
    { id: 'p', date: '2026-11-04', type: 'PROCESSED', bags: '2', weight_kg: '100', created_at: 'c' },
    { id: 'q', date: '2026-11-04', type: 'PRODUCED', product: 'Mill Atta', weight_kg: '90', created_at: 'd' },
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
  assert.equal(Calc.describeFields(a), 'Bags 3; Kg 150; Mill Atta kg 120');
});
