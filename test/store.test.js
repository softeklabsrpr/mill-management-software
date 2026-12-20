// The store (js/store.js) on an in-memory folder: month CSVs, safe writes,
// backups and their pruning, undo, restore and the change log.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Papa from '../js/papa.js';
import Calc from '../js/calc.js';
import Csv from '../js/csv.js';
import { FakeDir } from './fake-fs.js';
import { createStore, copyMonths, listMonths, readAll, readMonth, readLog, KEEP_BACKUPS, LOG_FILE } from '../js/store.js';

// A clock that moves on a minute per call, so backup names are distinct and predictable.
function setup(start = new Date(2026, 11, 19, 9, 0, 0)) {
  const dir = new FakeDir();
  let t = start.getTime();
  const store = createStore(dir, { now: () => new Date((t += 60e3)) });
  return { dir, store };
}
const backups = (dir) => (dir.entries.has('backups') ? dir.entries.get('backups').names() : []);
const W = (date, extra = {}) => ({ type: 'WHEAT_IN', date, bags: '4', weight_kg: '200', rate_per_kg: '25', ...extra });

test('add, read back and delete through the month CSV, in the desktop app format', async () => {
  const { dir, store } = setup();
  const tricky = 'Paid half, rest "tomorrow"\nsecond line';
  await store.add(W('2026-11-30'));
  const a = await store.add(W('2026-12-05', { bags: '2', weight_kg: '50', rate_per_kg: '34.5', party: 'Supplier, & Co "A"', note: tricky }));
  const b = await store.add({ type: 'PRODUCTION_HOUR', date: '2026-12-05', hour: '06:00', bags: '3', weight_kg: '150', 'bags.atta.25': '4', 'bags.chokar.45': '1' });

  assert.deepEqual(await listMonths(dir), ['2026-12', '2026-11']);
  const rows = await readMonth(dir, '2026-12');
  assert.deepEqual(rows, [a, b]);
  assert.equal(rows[0].note, tricky);
  assert.equal(rows[0].amount, '1725');
  assert.deepEqual(Object.keys(rows[0]), Calc.COLUMNS);
  assert.deepEqual([rows[1].hour, rows[1].atta_kg, rows[1].chokar_kg, rows[1].bags_by_size], ['06:00', '100', '45', 'chokar 45x1; atta 25x4']);

  const text = dir.text('2026-12.csv');
  assert.ok(text.startsWith('\uFEFF' + Calc.COLUMNS.join(',') + '\r\n'), 'BOM + header + CRLF');
  assert.ok(text.endsWith('\r\n'));
  assert.equal(Papa.parse(text.slice(1), { header: true, skipEmptyLines: true }).errors.length, 0);

  assert.equal(await store.remove(a.date, a.id), true);
  assert.deepEqual((await readMonth(dir, '2026-12')).map((r) => r.id), [b.id]);
  assert.equal(await store.remove(a.date, a.id), false);
  assert.ok(!dir.names().some((n) => n.endsWith('.tmp')), 'no temp file left');
});

test('reads LF files and files without a BOM or the updated_at column (desktop v0.2.0)', async () => {
  const { dir } = setup();
  const cols = Calc.COLUMNS.filter((c) => c !== 'updated_at');
  dir.put('2026-10.csv', cols.join(',') + '\n' + cols.map((c) => ({ id: 'x1', date: '2026-10-01', type: 'WHEAT_IN', bags: '1', weight_kg: '50', rate_per_kg: '20', amount: '1000' }[c] ?? '')).join(',') + '\n');
  const rows = await readAll(dir);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, '1000');
  assert.equal(rows[0].updated_at, '');
});

test('rules: bags in hand across months, bad input writes nothing', async () => {
  const { dir, store } = setup();
  await assert.rejects(store.add(W('2026-12-05', { weight_kg: 'abc' })), /more than 0/);
  assert.deepEqual(dir.names(), []);
  await store.add(W('2026-11-02', { bags: '10', weight_kg: '500' }));
  await store.add({ type: 'PRODUCTION_HOUR', date: '2026-11-02', hour: '07:00', bags: '6', weight_kg: '300', 'bags.atta.50': '5' });
  await store.add({ type: 'EMPTY_BAGS_SOLD', date: '2026-12-01', bags: '4', rate_per_bag: '5' });
  await assert.rejects(store.add({ type: 'EMPTY_BAGS_DISCARDED', date: '2026-12-02', bags: '3' }), /Only 2 empty bags/);
  assert.equal(Calc.bagsInHand(await readAll(dir)), 2);
});

test('update rewrites in place, keeps id/created_at/date; refuses date change and old types', async () => {
  const { dir, store } = setup();
  const a = await store.add(W('2026-12-03'));
  const b = await store.add(W('2026-12-04'));
  const row = await store.update(a.date, a.id, W(a.date, { bags: '3', weight_kg: '150', price_by: 'total', amount: '4000', party: 'Supplier C' }));
  assert.equal(row.id, a.id);
  assert.equal(row.created_at, a.created_at);
  assert.ok(row.updated_at);
  assert.equal(row.rate_per_kg, '26.67');
  assert.deepEqual((await readMonth(dir, '2026-12')).map((r) => r.id), [a.id, b.id]);
  await assert.rejects(store.update(a.date, a.id, W('2026-12-09')), /cannot be changed/);
  assert.equal(await store.update(a.date, 'nope', W(a.date)), null);
  const old = { ...Object.fromEntries(Calc.COLUMNS.map((c) => [c, ''])), id: 'old', date: '2026-12-03', type: 'SOLD', product: 'Mill Atta', weight_kg: '10' };
  dir.put('2026-12.csv', Csv.toCsv([...(await readMonth(dir, '2026-12')), old]));
  await assert.rejects(store.update(old.date, 'old', W(old.date)), /cannot be edited/);
});

test('a locked month file (Excel) leaves the file as it was and the error says what to do', async () => {
  const { dir, store } = setup();
  await store.add(W('2026-12-03'));
  const before = dir.text('2026-12.csv');
  dir.fail = (name) => name === '2026-12.csv';
  await assert.rejects(store.add(W('2026-12-04')), (e) => e.name === 'NoModificationAllowedError');
  assert.equal(dir.text('2026-12.csv'), before);
  dir.fail = null;
  // The entry that failed was never half-saved; trying again saves it once.
  await store.add(W('2026-12-04'));
  assert.equal((await readMonth(dir, '2026-12')).length, 2);
});

test('every change backs up the month first; only the newest KEEP_BACKUPS are kept', async () => {
  const { dir, store } = setup();
  const first = await store.add(W('2026-12-01'));
  assert.deepEqual(backups(dir), ['2026-12_2026-12-19_090200_add.csv']);
  assert.equal(Csv.parseMonth(dir.entries.get('backups').text(backups(dir)[0])).length, 0, 'backup holds the month before the change');
  for (let i = 0; i < KEEP_BACKUPS + 5; i++) await store.add(W('2026-12-02'));
  const names = backups(dir);
  assert.equal(names.length, KEEP_BACKUPS);
  assert.ok(!names.includes('2026-12_2026-12-19_090200_add.csv'), 'oldest pruned');
  dir.entries.get('backups').put('notes.txt', 'mine');
  await store.remove(first.date, first.id);
  assert.ok(dir.entries.get('backups').names().includes('notes.txt'), 'other files never deleted');
  const list = await store.listBackups();
  assert.equal(list[0].action, 'delete');
  assert.equal(list[0].label, 'Before deleting');
  assert.equal(list[0].rows, KEEP_BACKUPS + 6);
});

test('undo puts back add, edit and delete one by one, and is itself backed up', async () => {
  const { dir, store } = setup();
  const a = await store.add(W('2026-12-01'));
  await store.update(a.date, a.id, W(a.date, { bags: '9' }));
  await store.remove(a.date, a.id);
  assert.equal((await store.load()).undo, 'delete Wheat bought 2026-12-01');
  assert.equal(await store.undo(), 'delete Wheat bought 2026-12-01');
  assert.equal((await readMonth(dir, '2026-12'))[0].bags, '9');
  assert.equal(await store.undo(), 'edit Wheat bought 2026-12-01');
  assert.equal((await readMonth(dir, '2026-12'))[0].bags, '4');
  assert.equal(await store.undo(), 'add Wheat bought 2026-12-01');
  assert.deepEqual(await readMonth(dir, '2026-12'), []);
  assert.equal(await store.undo(), null);
  assert.equal(backups(dir).filter((n) => n.endsWith('_undo.csv')).length, 3);
});

test('restore makes a backup the month file again, and can be undone', async () => {
  const { dir, store } = setup();
  await store.add(W('2026-12-01'));
  await store.add(W('2026-12-02'));
  const [, older] = await store.listBackups(); // the month before the first add (empty)... newest first
  const one = (await store.listBackups()).find((b) => b.rows === 1);
  await store.restore(one.name);
  assert.equal((await readMonth(dir, '2026-12')).length, 1);
  await store.undo();
  assert.equal((await readMonth(dir, '2026-12')).length, 2);
  assert.ok(older);
  await assert.rejects(store.restore('../2026-12.csv'), /Not a backup/);
});

test('change log: one line per changed entry, before -> after, with the backup to restore from', async () => {
  const { dir, store } = setup();
  const a = await store.add(W('2026-12-01', { party: 'Supplier A' }));
  await store.update(a.date, a.id, W(a.date, { bags: '5', party: 'Supplier A' }));
  await store.remove(a.date, a.id);
  await store.undo();
  const log = await readLog(dir);
  assert.deepEqual(log.map((l) => l.action), ['undo', 'delete', 'edit', 'add']);
  assert.equal(log[3].what, 'Entry added');
  assert.match(log[3].after, /Bags 4; Kg 200; Rate ₹\/kg 25; Amount ₹ 5000; Supplier \/ buyer Supplier A/);
  assert.equal(log[2].what, 'Bags: 4 → 5');
  assert.equal(log[1].what, 'Entry deleted');
  assert.equal(log[0].what, 'Entry added', 'undo of a delete adds the entry back');
  assert.equal(log[2].entry_id, a.id);
  assert.ok(backups(dir).includes(log[2].backup), 'each line names its backup');
  const text = dir.text(LOG_FILE);
  assert.ok(text.startsWith('\uFEFFtime,action,'));
  assert.equal(text.split('\r\n').filter(Boolean).length, 5, 'header + 4 lines, CRLF');
});

test('a change log that cannot be written is reported, the entry stays saved', async () => {
  const { dir, store } = setup();
  dir.fail = (name) => name.startsWith(LOG_FILE);
  await store.add(W('2026-12-01'));
  assert.equal((await readMonth(dir, '2026-12')).length, 1);
  assert.match(store.warning, /change log/);
});

test('copyMonths never overwrites', async () => {
  const { dir, store } = setup();
  await store.add(W('2026-12-05'));
  await store.add(W('2026-11-05'));
  const other = new FakeDir('usb');
  other.put('2026-12.csv', 'keep me');
  assert.equal(await copyMonths(dir, other), 1);
  assert.equal(other.text('2026-12.csv'), 'keep me');
  assert.equal(other.text('2026-11.csv'), dir.text('2026-11.csv'));
});

test('1,500-row month round-trips; the sample month parses and follows every rule', async () => {
  const rows = [];
  for (let i = 0; i < 1500; i++) rows.push({ ...Calc.buildEntry(W('2026-11-15', { bags: '1', weight_kg: '10', rate_per_kg: '40', note: `n${i}, "q"\nx` })).row, id: String(i), created_at: 't' });
  const back = Csv.parseMonth(Csv.toCsv(rows));
  assert.deepEqual(back[1499], rows[1499]);
  assert.equal(Calc.summarize(back).wheatIn.amount, 600000);

  // A month written by v2.1 reads with the v3 columns blank, and writes back the same rows.
  const text = readFileSync(new URL('./fixtures/v2.1-month-2026-11.csv', import.meta.url), 'utf8');
  const v21 = Csv.parseMonth(text);
  assert.ok(v21.length > 50 && v21.every((r) => r.hour === '' && r.bags_by_size === ''));
  assert.deepEqual(Csv.parseMonth(Csv.toCsv(v21)), v21);
});
