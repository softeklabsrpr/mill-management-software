// Builds the "Try with sample data" folder: about two months of a MADE-UP mill (2026-10-20 to 2026-12-19).
// Every name, vehicle, rate and weight here is invented. Never put real data in it.
// The rows are made by the app's own rules (Calc.buildEntry, Calc.buildGatePass) and written by its own CSV
// writer; the last day goes through the app's own store (js/store.js), so backups/ and log.csv are real ones.
// Writes samples/sample-folder.json (what the app copies into the browser) and samples/mill-sample-data.zip.
// Run: npm run sample-folder
import { writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Calc from '../js/calc.js';
import Csv from '../js/csv.js';
import { createStore } from '../js/store.js';
import { FakeDir } from '../test/fake-fs.js';

const FIRST = '2026-10-20', LAST = '2026-12-19';
const root = fileURLToPath(new URL('..', import.meta.url));

let seed = 20261219;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = (a) => a[Math.floor(rand() * a.length)];
const round = (n, to) => Math.round(n / to) * to;
let ids = 0;
const uuid = () => { ids++; const h = (n) => Math.floor(rand() * 16 ** n).toString(16).padStart(n, '0'); return `${h(8)}-${h(4)}-4${h(3)}-a${h(3)}-${h(6)}${h(6)}`; };

// Invented names only.
const SUPPLIERS = ['Kisan Grain Co.', 'Hari Om Agro', 'Mandi Trader Ramlal', 'Green Field Farms'];
const BAG_BUYERS = ['Bardana Wala Sunil', 'Recycle Bags Co.'];
const PARTIES = ['Annapurna Kirana', 'City Bakers', 'Gupta General Store', 'Hotel Rasoi', 'Laxmi Traders',
  'Modern Sweets', 'New Bharat Stores', 'Sai Cattle Feed', 'Sunrise Foods', 'Verma Wholesale'];
const VEHICLES = ['XX-01-AB-1234', 'XX-02-CD-5678', 'XX-03-EF-2468', 'XX-04-GH-1357', 'XX-05-JK-9090'];
const DRIVERS = ['Ramesh', 'Mohan', 'Iqbal', 'Gurpreet'];
const BROKERS = ['Sharma Dalal', 'Jain Dalal', ''];
// What a party buys: [item, filling kg per bag, rate per bag ₹]. Made-up rates.
const GOODS = {
  Atta: [[50, 1480], [25, 760], [10, 320]], Maida: [[50, 1650]], 'Maida 2nd': [[50, 1380]], Suji: [[50, 1820], [25, 930]],
  Dalia: [[25, 880]], Chokar: [[40, 860]], 'Chokar fine': [[40, 920]],
};
// Made-up yields (share of wheat processed); the rest is wastage.
const YIELD = { atta_kg: 0.40, maida_kg: 0.22, maida2_kg: 0.10, suji_kg: 0.06, dalia_kg: 0.02, chokar_kg: 0.12, chokar_fine_kg: 0.06 };

const dates = [];
for (let d = new Date(FIRST + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= LAST; d.setUTCDate(d.getUTCDate() + 1)) dates.push(d.toISOString().slice(0, 10));
const offDays = new Set(['2026-11-01', '2026-11-08', '2026-11-22', '2026-12-06']); // maintenance / Sunday off: no production

let passNo = 500;
// The inputs for one day, given every row saved before it.
function dayInputs(date, all, first) {
  const out = [];
  if (first) {
    out.push({ type: 'WHEAT_IN', date, bags: '600', weight_kg: '30120', price_by: 'rate', rate_per_kg: '26.40', party: SUPPLIERS[0], note: 'Opening lot' });
    out.push({ type: 'STOCK_ADJUST', date, atta_kg: '6500', maida_kg: '3200', maida2_kg: '1500', suji_kg: '900', dalia_kg: '300', chokar_kg: '2400', chokar_fine_kg: '1100', note: 'Opening stock, counted' });
  }
  for (let i = 0, n = int(0, 2); i < n; i++) {
    const bags = int(90, 170);
    const w = Math.round(bags * (49.4 + rand()));
    out.push(rand() < 0.75
      ? { type: 'WHEAT_IN', date, bags: String(bags), weight_kg: String(w), price_by: 'rate', rate_per_kg: pick(['25.80', '26.10', '26.40', '26.75', '27.20']), party: pick(SUPPLIERS), note: rand() < 0.2 ? 'Paid by bank' : '' }
      : { type: 'WHEAT_IN', date, bags: String(bags), weight_kg: String(w), price_by: 'total', amount: String(round(w * 26.5, 10)), party: pick(SUPPLIERS), note: 'Lump sum' });
  }
  if (!offDays.has(date)) {
    const stock = Calc.wheatStock(all);
    const bags = Math.min(int(110, 150), stock.bags);
    if (bags > 0) {
      const w = bags * 50;
      const p = Object.fromEntries(Object.entries(YIELD).map(([c, y]) => [c, String(round(w * y * (0.95 + rand() * 0.1), 5))]));
      const total = Object.values(p).reduce((t, v) => t + Number(v), 0);
      if (total > w) p.atta_kg = String(Number(p.atta_kg) - (total - w) - 50);
      out.push({ type: 'PRODUCTION', date, bags: String(bags), weight_kg: String(w), ...p, note: rand() < 0.1 ? 'Power cut 1 hour' : '' });
    }
  }
  return out;
}

function bagsInputs(date, all) {
  const out = [];
  const inHand = Calc.bagsInHand(all);
  if (inHand > 250 && rand() < 0.6) {
    const n = int(150, Math.min(450, inHand - 50));
    out.push(rand() < 0.7
      ? { type: 'EMPTY_BAGS_SOLD', date, bags: String(n), price_by: 'rate', rate_per_bag: pick(['9', '10', '11']), party: pick(BAG_BUYERS) }
      : { type: 'EMPTY_BAGS_SOLD', date, bags: String(n), price_by: 'total', amount: String(n * 10), party: pick(BAG_BUYERS) });
  }
  if (inHand > 20 && rand() < 0.25) out.push({ type: 'EMPTY_BAGS_DISCARDED', date, bags: String(int(1, 6)), note: pick(['Torn', 'Wet in rain', 'Rat damage']) });
  return out;
}

// A gate pass sending what is in stock: 2-5 item lines, a truck load of about 5-12 t.
function passInput(date, all) {
  const stock = Calc.productStock(all);
  const items = [];
  const names = ['Atta', ...(rand() < 0.7 && stock.Maida > 2000 ? ['Maida'] : []), ...Object.keys(GOODS).filter((p) => p !== 'Atta' && p !== 'Maida' && stock[p] > 600).sort(() => rand() - 0.5).slice(0, int(1, 4))];
  for (const p of names) {
    const [filling, rate] = pick(GOODS[p]);
    const bags = Math.min(p === 'Atta' ? int(80, 200) : p === 'Maida' ? int(40, 120) : int(15, 70), Math.floor((stock[p] * (p === 'Atta' ? 0.8 : 0.5)) / filling));
    if (bags > 0) items.push({ product: p, bags: String(bags), filling_kg: String(filling), rate_per_bag: String(rate) });
  }
  if (rand() < 0.15) items.push({ product: 'PP bardana (empty bags)', bags: String(int(50, 100)), filling_kg: '0.1', rate_per_bag: '10' });
  if (!items.length) return null;
  const kg = items.reduce((t, i) => t + Number(i.bags) * Number(i.filling_kg), 0);
  passNo++;
  return {
    date, pass_no: String(passNo), party: pick(PARTIES), vehicle: pick(VEHICLES), driver: pick(DRIVERS), broker: pick(BROKERS),
    order_no: rand() < 0.6 ? `ORD-${int(1000, 9999)}` : '', invoice_no: `INV-${passNo}`,
    kanta_kg: String(Math.round(kg * (0.996 + rand() * 0.008))), note: pick(['', '', 'ok', '1 bag short', '20 kg more', 'Checked at gate']),
    items,
  };
}

const at = (date, k) => `${date}T${String(6 + Math.min(k, 14)).padStart(2, '0')}:${String(int(0, 59)).padStart(2, '0')}:00.000Z`;

// 1. Every day but the last: rows built by the app's rules, written with its CSV writer.
const all = [];
const keep = (row, date, k) => { row.id = uuid(); row.created_at = at(date, k); all.push(row); };
let passes = 0;
for (const date of dates.slice(0, -1)) {
  let k = 0;
  const run = (input) => { const { row, error } = Calc.buildEntry(input, all); if (error) throw new Error(`${date} ${input.type}: ${error}`); keep(row, date, k++); };
  dayInputs(date, all, date === FIRST).forEach(run);
  bagsInputs(date, all).forEach(run);
  if (date === '2026-11-30') run({ type: 'STOCK_ADJUST', date, chokar_kg: '-35', suji_kg: '-12', note: 'Month-end count' });
  if (!offDays.has(date) && rand() < 0.75) {
    const input = passInput(date, all);
    if (input) {
      const { rows, error } = Calc.buildGatePass(input, all);
      if (error) throw new Error(`${date} gate pass: ${error}`);
      const t = at(date, k++);
      for (const r of rows) { r.id = uuid(); r.created_at = t; all.push(r); }
      passes++;
    }
  }
}
const dir = new FakeDir('Mill sample data');
for (const ym of [...new Set(all.map((r) => Calc.monthOf(r.date)))]) dir.put(ym + '.csv', Csv.toCsv(all.filter((r) => Calc.monthOf(r.date) === ym)));

// 2. The last day through the app's own store: real backups/ and log.csv lines, one edit and one delete.
let clock = new Date(LAST + 'T05:30:00');
const store = createStore(dir, { now: () => (clock = new Date(clock.getTime() + 7 * 60000)) });
globalThis.crypto.randomUUID = uuid;
const saved = [];
for (const input of [...dayInputs(LAST, await (await store.load()).rows, false), { type: 'WHEAT_IN', date: LAST, bags: '120', weight_kg: '6010', price_by: 'rate', rate_per_kg: '26.10', party: SUPPLIERS[1] }]) saved.push(await store.add(input));
for (let i = 0; i < 2; i++) { const input = passInput(LAST, (await store.load()).rows); if (input) { await store.saveGatePass(input); passes++; } }
for (const input of bagsInputs(LAST, (await store.load()).rows)) await store.add(input);
// The last wheat entry's rate was typed wrong and fixed; a discarded-bags entry was added by mistake and deleted.
const wheat = saved.at(-1);
await store.update(LAST, wheat.id, { ...Calc.inputFromRow(wheat), price_by: 'rate', rate_per_kg: '26.40' });
const wrong = await store.add({ type: 'EMPTY_BAGS_DISCARDED', date: LAST, bags: '2', note: 'Entered by mistake' });
await store.remove(LAST, wrong.id);

// 3. Write the bundle the app loads, and a zip of the same folder.
const files = {};
const walk = (d, pre) => { for (const [n, e] of [...d.entries].sort()) e.kind === 'directory' ? walk(e, pre + n + '/') : (files[pre + n] = d.text(n)); };
walk(dir, '');
const rows = (await store.load()).rows;
const bundle = { name: 'Mill sample data', note: 'Made-up sample data. Every name, vehicle and number is invented.', from: FIRST, to: LAST, files };
writeFileSync(join(root, 'samples/sample-folder.json'), JSON.stringify(bundle) + '\n');
const tmp = mkdtempSync(join(tmpdir(), 'mill-sample-'));
const top = join(tmp, 'Mill sample data');
for (const [p, text] of Object.entries(files)) { mkdirSync(dirname(join(top, p)), { recursive: true }); writeFileSync(join(top, p), text); }
const zip = join(root, 'samples/mill-sample-data.zip');
rmSync(zip, { force: true });
execFileSync('zip', ['-qrX', zip, 'Mill sample data'], { cwd: tmp });
rmSync(tmp, { recursive: true, force: true });
const count = (t) => rows.filter((r) => r.type === t).length;
console.log(`${Object.keys(files).length} files, ${rows.length} rows: ${count('WHEAT_IN')} wheat bought, ${count('PRODUCTION')} production, ${count('EMPTY_BAGS_SOLD')} bags sold, ${count('EMPTY_BAGS_DISCARDED')} discarded, ${count('STOCK_ADJUST')} stock corrections, ${passes} gate passes (${count('GATE_PASS')} item lines)`);
