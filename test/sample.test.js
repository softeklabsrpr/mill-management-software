// "Try with sample data": the loader (js/sample.js) and the made-up sample folder it copies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FakeDir } from './fake-fs.js';
import { writeSample, sampleWanted } from '../js/sample.js';
import { createStore, listBackups, readLog } from '../js/store.js';
import Calc from '../js/calc.js';
import Csv from '../js/csv.js';

const bundle = JSON.parse(readFileSync(new URL('../samples/sample-folder.json', import.meta.url), 'utf8'));

test('only ?sample=1 asks for the sample', () => {
  assert.equal(sampleWanted('?sample=1'), true);
  assert.equal(sampleWanted('?x=2&sample=1'), true);
  for (const s of ['', '?sample=0', '?sample', '?samples=1']) assert.equal(sampleWanted(s), false, s);
});

test('writeSample copies every file and starts fresh each time', async () => {
  const root = new FakeDir('opfs');
  root.put('keep.txt', 'not touched');
  let dir = await writeSample(root, bundle);
  assert.equal(dir.name, 'Mill sample data');
  const store = createStore(dir, { now: () => new Date('2026-12-19T12:00:00') });
  await store.add({ type: 'EMPTY_BAGS_DISCARDED', date: '2026-12-19', bags: '1', note: 'test' });
  assert.notEqual(dir.text('2026-12.csv'), bundle.files['2026-12.csv']);
  dir = await writeSample(root, bundle);
  for (const [path, text] of Object.entries(bundle.files)) {
    const parts = path.split('/');
    let d = dir;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
    assert.equal(d.text(parts.at(-1)), text, path);
  }
  assert.equal((await listBackups(dir)).length, Object.keys(bundle.files).filter((p) => p.startsWith('backups/')).length);
  assert.equal(root.text('keep.txt'), 'not touched');
});

test('writeSample refuses a bad bundle or file name', async () => {
  const root = new FakeDir('opfs');
  await assert.rejects(writeSample(root, {}), /not readable/);
  await assert.rejects(writeSample(root, { name: 'x', files: { '../2026-12.csv': '' } }), /Bad file name/);
});

test('the sample folder is two months of rows that pass the app\'s own checks', async () => {
  const months = Object.keys(bundle.files).filter((p) => /^\d{4}-\d{2}\.csv$/.test(p)).sort();
  assert.deepEqual(months, ['2026-10.csv', '2026-11.csv', '2026-12.csv']);
  for (const m of months) assert.match(bundle.files[m], /^\uFEFFid,date,type,.*\r\n/);
  const rows = months.flatMap((m) => Csv.parseMonth(bundle.files[m]));
  const count = (t) => rows.filter((r) => r.type === t).length;
  for (const t of ['WHEAT_IN', 'PRODUCTION', 'EMPTY_BAGS_SOLD', 'EMPTY_BAGS_DISCARDED', 'STOCK_ADJUST']) assert.ok(count(t) > 0, t);
  const passes = Calc.gatePasses(rows);
  assert.ok(passes.length >= 35, `${passes.length} gate passes`);
  assert.ok(passes.filter((p) => p.items.length > 1).length >= 30);
  assert.ok(passes.every((p) => Number(p.kanta_kg) > 0 && p.vehicle && p.driver));
  assert.ok(rows.some((r) => Number(r.maida2_kg) > 0) && rows.some((r) => Number(r.chokar_fine_kg) > 0));
  // Every saved row is one the app itself would build.
  for (const r of rows.filter((x) => x.type !== 'GATE_PASS')) assert.equal(Calc.buildEntry(Calc.inputFromRow(r), rows, r.id).error, null, r.id);
  const stock = Calc.wheatStock(rows);
  assert.ok(stock.bags > 0 && Calc.bagsInHand(rows) >= 0);
  assert.ok(Object.values(Calc.productStock(rows)).every((kg) => kg >= 0));
  // The log and backups were made by the store.
  const dir = await writeSample(new FakeDir('opfs'), bundle);
  assert.ok((await readLog(dir)).length >= 5);
  assert.ok((await readLog(dir)).some((l) => l.action === 'edit') && (await readLog(dir)).some((l) => l.action === 'delete'));
});
