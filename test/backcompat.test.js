// Back-compat (D-053..D-057): a v2.1 data folder opens in v3 with the same totals, under the new
// product names, and nothing is written until the user saves something.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FakeDir } from './fake-fs.js';
import { writeSample } from '../js/sample.js';
import { createStore } from '../js/store.js';
import Calc from '../js/calc.js';

// The v2.1.1 sample folder, as v2.1 wrote it (made-up data). Totals below were taken with the v2.1 code.
const bundle = JSON.parse(readFileSync(new URL('./fixtures/v2.1-folder.json', import.meta.url), 'utf8'));

test('a v2.1 folder opens with the v2.1 totals under the new product names', async () => {
  const dir = await writeSample(new FakeDir('opfs'), bundle);
  const before = Object.fromEntries(Object.keys(bundle.files).map((p) => [p, p]));
  const store = createStore(dir, { now: () => new Date('2026-12-19T12:00:00') });
  const { rows } = await store.load();
  assert.equal(rows.length, 380);
  assert.equal(rows.filter((r) => r.type === 'PRODUCTION_HOUR').length, 0);
  assert.ok(rows.filter((r) => r.type === 'PRODUCTION').length > 0, 'old whole-day rows are read');

  assert.deepEqual(Calc.wheatStock(rows), { bags: 753, kg: 37150 });
  assert.equal(Calc.bagsInHand(rows), 344);
  assert.deepEqual(Calc.productStock(rows), {
    'Maida 1st': 3560, 'Maida 2nd': 1925, 'Suji Moti': 658, 'Suji Barik': 0, 'Choker Mota': 10670, 'Choker Fine': 400, 'Mill Atta': 2700, 'Chakki Atta': 0, Dalia: 470,
  });
  assert.deepEqual(Calc.bagStock(rows), {}, 'v2 had no bag sizes: bag stock starts at 0 until counted');

  const s = Calc.summarize(rows);
  assert.deepEqual(s.wheatIn, { bags: 8093, kg: 404150, amount: 10686670.2 });
  assert.deepEqual(s.processed, { bags: 7340, kg: 367000 });
  assert.equal(s.produced.totalKg, 359520);
  assert.deepEqual(s.produced.byProduct, {
    'Maida 1st': 80660, 'Maida 2nd': 36875, 'Suji Moti': 21995, 'Suji Barik': 0, 'Choker Mota': 43905, 'Choker Fine': 22100, 'Mill Atta': 146665, 'Chakki Atta': 0, Dalia: 7320,
  });
  assert.equal(s.produced.bags, 0);
  assert.equal(s.recoveryPct, Math.round((359520 / 367000) * 10000) / 100);
  assert.deepEqual(s.gatePasses, { passes: 45, bags: 11650, kg: 355079.5, amount: 10575120 });
  assert.equal(Calc.summarize(rows.filter((r) => r.date.startsWith('2026-11'))).produced.totalKg, 174860);

  // Old names in old gate passes map to the new ones for stock.
  const names = new Set(Calc.gatePasses(rows).flatMap((p) => p.items.map((i) => Calc.productOf(i.product))).filter(Boolean));
  for (const n of names) assert.ok(Calc.PRODUCTS.includes(n), n);

  // Opening a folder writes nothing: every file is still exactly as v2.1 left it.
  for (const path of Object.keys(before)) {
    const parts = path.split('/');
    let d = dir;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
    assert.equal(d.text(parts.at(-1)), bundle.files[path], path);
  }
});

test('in a v2.1 folder, old rows are delete-only and new hours add alongside them', async () => {
  const dir = await writeSample(new FakeDir('opfs'), bundle);
  const store = createStore(dir, { now: () => new Date('2026-12-20T12:00:00') });
  const { rows } = await store.load();
  const oldDay = rows.find((r) => r.type === 'PRODUCTION');
  assert.equal(Calc.canEdit(oldDay), false);
  await assert.rejects(store.update(oldDay.date, oldDay.id, Calc.inputFromRow(oldDay)), /cannot be edited/);
  await assert.rejects(store.add({ type: 'PRODUCTION', date: '2026-12-19', bags: '1', weight_kg: '50', atta_kg: '40' }), /by the hour/);
  await store.add({ type: 'PRODUCTION_HOUR', date: '2026-12-20', hour: '08:00', weight_kg: '1000', 'bags.atta.50': '10', 'bags.maida.50': '6' });
  const after = (await store.load()).rows;
  const day = Calc.summarize(after.filter((r) => r.date === '2026-12-20'));
  assert.equal(day.produced.hours, 1);
  assert.equal(day.produced.bags, 16);
  assert.ok(day.produced.byProduct['Mill Atta'] >= 500 && day.produced.byProduct['Maida 1st'] >= 300);
  // Bag stock starts with the first bags by size; the old passes before it were kg only.
  assert.deepEqual(Calc.bagStock(after), { 'Maida 1st': { 50: 6 }, 'Mill Atta': { 50: 10 } });
  const pass = { date: '2026-12-20', party: 'Party A', vehicle: 'RJ 01 AB 1234', driver: 'Ram', kanta_kg: '600', items: [{ product: 'Mill Atta', bags: '12', filling_kg: '50' }] };
  assert.deepEqual(Calc.buildGatePass(pass, after).warnings, ['Only 10 bags of Mill Atta 50 kg in stock; this pass sends 12.']);
  assert.deepEqual(Calc.buildGatePass(pass, rows).warnings, [], 'no bag stock counted yet: nothing to warn about');
  await store.remove(oldDay.date, oldDay.id);
  assert.ok(!(await store.load()).rows.some((r) => r.id === oldDay.id), 'an old row can still be deleted');
});
