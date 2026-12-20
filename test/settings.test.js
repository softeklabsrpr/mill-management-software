// v3.1.0: the folder's settings (bag sizes, Choker limit, printed gate pass) in settings.json (D-060..D-063), the
// Choker % check (D-059), history kept apart from the sizes in Settings (D-061), and a v3.0 folder opening as before.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FakeDir } from './fake-fs.js';
import { writeSample } from '../js/sample.js';
import { createStore, listBackups, readLog } from '../js/store.js';
import * as Config from '../js/config.js';
import Calc from '../js/calc.js';

afterEach(() => Config.use(Config.defaults()));
const maida = Calc.productByLabel('Maida 1st');
const hour = (o) => ({ type: 'PRODUCTION_HOUR', date: '2026-12-20', hour: '08:00', ...o });

test('defaults: 50 and 25 kg for a new folder; a folder with saved bags keeps the sizes it uses', () => {
  const d = Config.defaults();
  assert.deepEqual(Object.keys(d.bag_sizes), Calc.ACTIVE.map(Calc.keyOf));
  for (const sizes of Object.values(d.bag_sizes)) assert.deepEqual(sizes, [50, 25]);
  assert.equal(d.choker_limit_pct, 30);
  assert.deepEqual([d.mill_name, d.print_rates], ['', true]);
  const rows = [{ bags_by_size: 'maida 50x3 44x10; atta 5x2' }, { bags_by_size: 'maida 44x1 47x1' }];
  const u = Config.defaults(rows, { mill_name: 'Old Browser Mill', print_rates: false });
  assert.deepEqual(u.bag_sizes.maida, [44, 50, 47], 'most bags first');
  assert.deepEqual(u.bag_sizes.atta, [5]);
  assert.deepEqual(u.bag_sizes.chakki_atta, [50, 25]);
  assert.deepEqual([u.mill_name, u.print_rates], ['Old Browser Mill', false], 'the browser\'s old gate pass settings are taken along');
});

test('settings are checked: bad sizes and limits are dropped, never guessed', () => {
  const s = Config.normalize({ bag_sizes: { maida: [50, '44', 0, -5, 'x', 50, 2000], dalia: [10] }, choker_limit_pct: 500, mill_name: '  Mill  ', print_rates: 'no' });
  assert.deepEqual(s.bag_sizes.maida, [50, 44]);
  assert.equal(s.bag_sizes.dalia, undefined, 'a retired product has no sizes');
  assert.deepEqual(s.bag_sizes.suji, [50, 25], 'a product missing from the file gets the defaults');
  assert.deepEqual([s.choker_limit_pct, s.mill_name, s.print_rates], [30, 'Mill', true]);
  assert.equal(Config.sizeError(maida, ''), 'Type the bag size in kg.');
  assert.match(Config.sizeError(maida, '0'), /more than 0/);
  assert.match(Config.sizeError(maida, '12.345'), /2 decimals/);
  assert.match(Config.sizeError(maida, '50'), /already has 50 kg/);
  assert.equal(Config.sizeError(maida, '44'), null);
  const added = Config.withSize(Config.settings(), maida, '44');
  assert.deepEqual(added.bag_sizes.maida, [50, 25, 44]);
  assert.deepEqual(Config.withoutSize(added, maida, 25).bag_sizes.maida, [50, 44]);
  assert.deepEqual(Config.settingsChanges(Config.settings(), { ...added, choker_limit_pct: 28 }), [
    { label: 'Maida 1st bag sizes', before: '50 kg, 25 kg', after: '50 kg, 25 kg, 44 kg' },
    { label: 'Choker % limit', before: '30%', after: '28%' },
  ]);
  assert.throws(() => Config.parseSettings('{not json'));
});

test('Choker % = Choker Mota + Choker Fine of all products packed; at or over the limit is flagged', () => {
  const by = { 'Maida 1st': 500, 'Maida 2nd': 200, 'Choker Mota': 200, 'Choker Fine': 100 };
  assert.equal(Calc.chokerPct(by), 30);
  assert.equal(Calc.chokerOver(30, 30), true, 'at the limit counts');
  assert.equal(Calc.chokerOver(29.99, 30), false);
  assert.equal(Calc.chokerOver(0, 30), false, 'nothing packed is not flagged');
  assert.equal(Calc.chokerPct({}), 0);
  const r = Calc.buildEntry(hour({ weight_kg: '1200', 'bags.maida.50': '10', 'bags.maida2.50': '4', 'bags.chokar.50': '4', 'bags.chokar_fine.25': '4' })).row;
  const t = Calc.productionTotals(r);
  assert.deepEqual([t.productsKg, t.chokerPct, t.shares['Maida 1st'], t.shares['Maida 2nd'], t.recoveryPct], [1000, 30, 50, 20, 83.33]);
  const day = Calc.dailySummary([r, Calc.buildEntry(hour({ hour: '09:00', 'bags.maida.50': '20' })).row]).days[0];
  assert.equal(day.choker_pct, 15, 'a day uses all its hours (300 of 2,000 kg)');
  assert.equal(Calc.summarize([r]).chokerPct, 30);
});

test('Chakki Atta is a product of its own, in its own new column', () => {
  const r = Calc.buildEntry(hour({ 'bags.chakki_atta.25': '8', 'bags.atta.50': '2' })).row;
  assert.deepEqual([r.chakki_atta_kg, r.atta_kg, r.bags_by_size], ['200', '100', 'atta 50x2; chakki_atta 25x8']);
  assert.equal(Calc.productStock([r])['Chakki Atta'], 200);
});

test('a size removed from Settings: old rows keep, show and edit with it (D-061)', () => {
  // Saved when Maida 1st had 44 kg bags.
  Config.use(Config.withSize(Config.settings(), maida, 44));
  const old = Object.assign(Calc.buildEntry(hour({ 'bags.maida.44': '3', 'bags.maida.50': '2' })).row, { id: 'h1' });
  // 44 kg is removed from Settings.
  Config.use(Config.withoutSize(Config.settings(), maida, 44));
  assert.deepEqual(Config.sizesOf(maida), [50, 25]);
  const own = Calc.parseBags(old.bags_by_size);
  assert.deepEqual(Config.sizesFor('Maida 1st', own), [50, 25, 44], 'the edit form shows the row\'s own size after the current ones');
  const input = Calc.inputFromRow(old);
  assert.equal(input['bags.maida.44'], '3');
  input['bags.maida.50'] = '5';
  const edited = Calc.buildEntry(input, [old], old.id).row;
  assert.equal(edited.bags_by_size, 'maida 50x5 44x3', 'the 44 kg bags are kept on edit');
  assert.equal(edited.maida_kg, '382');
  assert.deepEqual(Calc.changedFields(old, edited).map((c) => c.label), ['Maida 1st 50 kg bags', 'Maida 1st kg']);
  assert.deepEqual(Calc.bagStock([old]), { 'Maida 1st': { 44: 3, 50: 2 } }, 'stock by size keeps the old size');
});

test('settings.json: saved in the folder with a backup, a log line and Undo; opening writes nothing', async () => {
  const dir = new FakeDir('data');
  let t = new Date('2026-12-20T10:00:00');
  const store = createStore(dir, { now: () => (t = new Date(t.getTime() + 60000)), legacy: () => ({ mill_name: 'Browser Mill' }) });
  await store.add(hour({ 'bags.atta.25': '4' }));
  const before = dir.names();
  let l = await store.load();
  assert.equal(l.settingsSaved, false);
  assert.deepEqual(l.settings.bag_sizes.atta, [25], 'sizes the folder already uses');
  assert.equal(l.settings.mill_name, 'Browser Mill');
  assert.deepEqual(dir.names(), before, 'nothing written on open');

  const next = Config.withSize(l.settings, Calc.productByLabel('Mill Atta'), 50);
  assert.ok(await store.saveSettings(next, 'add Mill Atta 50 kg bags'));
  const text = dir.text('settings.json');
  assert.ok(!text.startsWith('\uFEFF') && text.endsWith('}\n'));
  assert.deepEqual(JSON.parse(text).bag_sizes.atta, [25, 50]);
  assert.equal(JSON.parse(text).mill_name, 'Browser Mill', 'the one-time copy of the browser\'s settings');
  l = await store.load();
  assert.deepEqual([l.settingsSaved, l.undo], [true, 'add Mill Atta 50 kg bags']);
  const b = (await listBackups(dir)).find((x) => x.settings);
  assert.ok(b && /^settings_2026-12-20_\d{6}_edit\.json$/.test(b.name), 'backed up first');
  assert.equal(b.rows, null);
  assert.deepEqual(JSON.parse((await dir.getDirectoryHandle('backups')).text(b.name)).bag_sizes.atta, [25], 'the backup holds the settings that were in use');
  const log = (await readLog(dir))[0];
  assert.deepEqual([log.action, log.type, log.what, log.backup], ['edit', 'Settings', 'Mill Atta bag sizes: 25 kg → 25 kg, 50 kg', b.name]);
  assert.equal(await store.saveSettings(next), null, 'nothing changed: nothing written');

  // Undo puts the settings back; Restore from the backup does too.
  assert.equal(await store.undo(), 'add Mill Atta 50 kg bags');
  assert.deepEqual((await store.load()).settings.bag_sizes.atta, [25]);
  assert.equal((await readLog(dir))[0].action, 'undo');
  await store.restore((await listBackups(dir)).find((x) => x.settings && x.action === 'undo').name);
  assert.deepEqual((await store.load()).settings.bag_sizes.atta, [25, 50]);
  // A file that cannot be read: the defaults and a message, nothing lost (the next change backs it up first).
  dir.put('settings.json', '{broken');
  l = await store.load();
  assert.match(l.settingsError, /could not be read/);
  assert.deepEqual(l.settings.bag_sizes.atta, [25]);
});

// The v3.0.0 sample folder as v3.0 wrote it (made-up data). Totals below were taken with the v3.0 code.
test('a v3.0 folder opens with the v3.0 totals under the new names, its sizes kept, nothing written', async () => {
  const bundle = JSON.parse(readFileSync(new URL('./fixtures/v3.0-folder.json', import.meta.url), 'utf8'));
  const dir = await writeSample(new FakeDir('opfs'), bundle);
  const l = await createStore(dir).load();
  const rows = l.rows;
  assert.equal(rows.length, 1149);
  assert.equal(rows.filter((r) => r.type === 'PRODUCTION_HOUR').length, 736);
  assert.deepEqual(Calc.wheatStock(rows), { bags: 1952, kg: 96138 });
  assert.equal(Calc.bagsInHand(rows), 360);
  assert.deepEqual(Calc.productStock(rows), { 'Maida 1st': 4420, 'Maida 2nd': 2785, 'Suji Moti': 2451, 'Suji Barik': 840, 'Choker Mota': 3625, 'Choker Fine': 2672, 'Mill Atta': 3050, 'Chakki Atta': 0, Dalia: 0 });
  assert.deepEqual(Calc.bagStock(rows)['Maida 1st'], { 25: 55, 44: 36, 47: 13, 50: 17 });
  assert.deepEqual(Calc.bagStock(rows)['Mill Atta'], { 5: 456, 10: 12, 25: 8, 50: 9 });
  const s = Calc.summarize(rows);
  assert.deepEqual(s.produced.byProduct, { 'Maida 1st': 140636, 'Maida 2nd': 63335, 'Suji Moti': 20577, 'Suji Barik': 6770, 'Choker Mota': 55895, 'Choker Fine': 34563, 'Mill Atta': 13985, 'Chakki Atta': 0, Dalia: 0 });
  assert.deepEqual([s.produced.totalKg, s.produced.bags, s.recoveryPct], [335761, 12323, 93.23]);
  assert.deepEqual(s.gatePasses, { passes: 86, bags: 12102, kg: 326421, amount: 9495480 });
  assert.equal(Calc.summarize(rows.filter((r) => r.date.startsWith('2026-12'))).produced.totalKg, 108746);
  // No settings.json yet: the sizes v3.0 saved are offered (most used first), nothing is written.
  assert.equal(l.settingsSaved, false);
  assert.deepEqual([...l.settings.bag_sizes.maida].sort((a, b) => a - b), [25, 44, 47, 50]);
  assert.deepEqual(l.settings.bag_sizes.chakki_atta, [50, 25]);
  for (const [path, text] of Object.entries(bundle.files)) {
    const parts = path.split('/');
    let d = dir;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
    assert.equal(d.text(parts.at(-1)), text, path);
  }
  assert.ok(!dir.names().includes('settings.json'));
  // Every v3.0 hour still edits with its own sizes.
  Config.use(l.settings);
  for (const r of rows.filter((x) => x.type === 'PRODUCTION_HOUR').slice(0, 50)) assert.equal(Calc.buildEntry(Calc.inputFromRow(r), rows, r.id).row.bags_by_size, Calc.formatBags(Calc.parseBags(r.bags_by_size)), r.id);
});
