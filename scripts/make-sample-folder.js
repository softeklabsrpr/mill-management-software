// Builds the "Try with sample data" folder: about two months of a MADE-UP mill (2026-10-21 to 2026-12-20), with
// production entered by the hour in bags of each size (v3), and the folder's settings.json (v3.1: bag sizes, Choker
// limit, mill name). Every name, vehicle, rate and weight here is invented.
// Never put real data in it.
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
import * as Config from '../js/config.js';
import Csv from '../js/csv.js';
import { createStore } from '../js/store.js';
import { FakeDir } from '../test/fake-fs.js';

const FIRST = '2026-10-21', LAST = '2026-12-20';
const root = fileURLToPath(new URL('..', import.meta.url));

let seed = 20261220;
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
// Made-up yields: about 93% of the wheat is packed; Choker (Mota + Fine) is a share of that picked per hour (mostly
// 22-28%, now and then 30% or more, so the red Choker check shows), the other products share the rest in these
// proportions. Rates (₹ per kg) are for the gate pass rate per bag.
const PACKED = 0.93;
const OTHERS = { 'Maida 1st': 0.40, 'Maida 2nd': 0.16, 'Suji Moti': 0.06, 'Suji Barik': 0.025, 'Mill Atta': 0.04, 'Chakki Atta': 0.03 };
const CHOKER_SPLIT = { 'Choker Mota': 0.62, 'Choker Fine': 0.38 };
const RATE = { 'Maida 1st': 33, 'Maida 2nd': 27.5, 'Suji Moti': 36, 'Suji Barik': 30, 'Choker Mota': 21.5, 'Choker Fine': 23, 'Mill Atta': 30, 'Chakki Atta': 34 };
// The mill's bag sizes (kg), as its Settings would have them. Maida 1st 30 kg is removed on the last day (through the
// store, so the change is in log.csv): the older hours keep their 30 kg bags.
const SIZES = { maida: [50, 44, 30, 47, 25], maida2: [50, 25, 10], suji: [50, 30, 25], suji2: [50, 25, 10], chokar: [45, 25, 10], chokar_fine: [48, 30, 10], atta: [50, 25, 10, 5], chakki_atta: [50, 25, 10] };
Config.use({ bag_sizes: SIZES, choker_limit_pct: 30, mill_name: 'Shree Example Flour Mill', print_rates: true });
// One day a new operator ran the mill: Choker over 30% all day.
const BAD_DAY = '2026-12-17';
const yields = (date) => {
  const ck = date === BAD_DAY ? 0.305 + rand() * 0.03 : rand() < 0.08 ? 0.30 + rand() * 0.04 : 0.22 + rand() * 0.06;
  const other = Object.values(OTHERS).reduce((a, b) => a + b, 0);
  return {
    ...Object.fromEntries(Object.entries(OTHERS).map(([p, y]) => [p, PACKED * (1 - ck) * (y / other)])),
    ...Object.fromEntries(Object.entries(CHOKER_SPLIT).map(([p, y]) => [p, PACKED * ck * y])),
  };
};

const dates = [];
for (let d = new Date(FIRST + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= LAST; d.setUTCDate(d.getUTCDate() + 1)) dates.push(d.toISOString().slice(0, 10));
const offDays = new Set(['2026-11-01', '2026-11-08', '2026-11-22', '2026-12-06']); // maintenance / Sunday off: no production

// Bags of each size for `kg` of a product: mostly the product's first sizes, sometimes a few of another, then the
// rest in its smallest bags. Always rounded down, so the bags never weigh more than `kg` (recovery stays under 100%);
// returns the kg left over, which is packed in the next hour.
function bagsFor(p, kg, input) {
  const sizes = Config.sizesOf(Calc.productByLabel(p));
  const counts = {};
  let left = kg;
  const main = sizes[rand() < 0.75 ? 0 : 1];
  for (const s of [...sizes.filter((x) => x !== main).slice(0, int(0, 2)).filter(() => rand() < 0.4), main]) {
    const n = s === main ? Math.floor(left / s) : Math.min(Math.floor(left / s), int(1, Math.max(1, Math.floor(left / s / 4))));
    if (n > 0) { counts[s] = (counts[s] || 0) + n; left -= n * s; }
  }
  const small = Math.min(...sizes);
  if (Math.floor(left / small) > 0) counts[small] = (counts[small] || 0) + Math.floor(left / small);
  for (const [s, n] of Object.entries(counts)) input[Calc.bagField(Calc.productByLabel(p), Number(s))] = String(n);
  return left - Math.floor(left / small) * small;
}

// The hours of one production day: a 12-14 hour shift from 06:00 or 07:00. Wheat is entered once at the first hour
// on most days (one total for the shift, as the mill's SUM UP sheet has it), every hour on the others.
function hourInputs(date, wheatBags) {
  const start = int(6, 7), hours = int(12, 14);
  const perHour = Array.from({ length: hours }, () => 0);
  for (let i = 0; i < wheatBags; i++) perHour[i % hours]++;
  const once = date !== LAST && rand() < 0.6;
  const carry = {};
  return perHour.map((bags, i) => {
    const kg = bags * 50;
    const input = { type: 'PRODUCTION_HOUR', date, hour: Calc.hourValue(start + i), note: i === 4 && rand() < 0.15 ? 'Power cut 15 min' : '' };
    if (!once) Object.assign(input, { bags: String(bags), weight_kg: String(kg) });
    else if (i === 0) Object.assign(input, { bags: String(wheatBags), weight_kg: String(wheatBags * 50), note: 'Wheat for the shift' });
    if (date === BAD_DAY && i === 0) input.note = 'New operator';
    for (const [p, y] of Object.entries(yields(date))) carry[p] = bagsFor(p, (carry[p] || 0) + kg * y * (0.98 + rand() * 0.03), input);
    return input;
  });
}

function dayInputs(date, all, first) {
  const out = [];
  if (first) {
    out.push({ type: 'WHEAT_IN', date, bags: '600', weight_kg: '30120', price_by: 'rate', rate_per_kg: '26.40', party: SUPPLIERS[0], note: 'Opening lot' });
    out.push({
      type: 'STOCK_ADJUST', date, note: 'Opening stock, counted',
      'bags.maida.50': '60', 'bags.maida.44': '12', 'bags.maida2.50': '30', 'bags.suji.50': '18', 'bags.suji2.50': '6',
      'bags.chokar.45': '40', 'bags.chokar.25': '20', 'bags.chokar_fine.48': '22', 'bags.atta.50': '14', 'bags.atta.10': '30', 'bags.chakki_atta.25': '16',
    });
  }
  for (let i = 0, n = int(0, 2); i < n; i++) {
    const bags = int(90, 170);
    const w = Math.round(bags * (49.4 + rand()));
    out.push(rand() < 0.75
      ? { type: 'WHEAT_IN', date, bags: String(bags), weight_kg: String(w), price_by: 'rate', rate_per_kg: pick(['25.80', '26.10', '26.40', '26.75', '27.20']), party: pick(SUPPLIERS), note: rand() < 0.2 ? 'Paid by bank' : '' }
      : { type: 'WHEAT_IN', date, bags: String(bags), weight_kg: String(w), price_by: 'total', amount: String(round(w * 26.5, 10)), party: pick(SUPPLIERS), note: 'Lump sum' });
  }
  if (!offDays.has(date)) {
    const bags = Math.min(int(110, 150), Calc.wheatStock([...all, ...out.map((i) => Calc.buildEntry(i, all).row).filter(Boolean)]).bags);
    if (bags > 20) out.push(...hourInputs(date, bags));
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

// A gate pass sending bags that are in stock: 2-5 lines of a product and bag size, a truck load of about 5-12 t.
let passNo = 500;
function passInput(date, all) {
  const stock = Calc.bagStock(all);
  const lines = Object.entries(stock).flatMap(([p, sizes]) => Object.entries(sizes).filter(([, n]) => n >= 10).map(([s, n]) => ({ p, s: Number(s), n })));
  lines.sort((a, b) => b.n * b.s - a.n * a.s);
  const items = [lines[0], ...lines.slice(1).sort(() => rand() - 0.5).slice(0, int(1, 4))].filter(Boolean).map(({ p, s, n }) => {
    const bags = Math.max(1, Math.floor(n * (0.4 + rand() * 0.4)));
    return { product: p, bags: String(bags), filling_kg: String(s), rate_per_bag: String(round(RATE[p] * s, 10)) };
  });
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

const at = (date, k) => `${date}T${String(5 + Math.floor(k / 3)).padStart(2, '0')}:${String((k % 3) * 20 + int(0, 19)).padStart(2, '0')}:00.000Z`;

// 1. Every day but the last: rows built by the app's rules, written with its CSV writer.
const all = [];
const keep = (row, date, k) => { row.id = uuid(); row.created_at = at(date, k); all.push(row); };
let passes = 0;
for (const date of dates.slice(0, -1)) {
  let k = 0;
  const run = (input) => { const { row, error } = Calc.buildEntry(input, all); if (error) throw new Error(`${date} ${input.type}: ${error}`); keep(row, date, k++); };
  dayInputs(date, all, date === FIRST).forEach(run);
  bagsInputs(date, all).forEach(run);
  if (date === '2026-11-30') run({ type: 'STOCK_ADJUST', date, 'bags.chokar.45': '-2', 'bags.suji.50': '-1', note: 'Month-end count' });
  for (let i = 0, n = offDays.has(date) ? 0 : int(1, 2); i < n; i++) {
    const input = passInput(date, all);
    if (!input) continue;
    const { rows, error } = Calc.buildGatePass(input, all);
    if (error) throw new Error(`${date} gate pass: ${error}`);
    const t = at(date, k++);
    for (const r of rows) { r.id = uuid(); r.created_at = t; all.push(r); }
    passes++;
  }
}
// The last day so far (the shift is running): its first hours are already in the file; the rest goes through the store.
const lastDay = dayInputs(LAST, all, false).filter((i) => i.type !== 'PRODUCTION_HOUR' || Calc.hourIndex(i.hour) < 12);
const viaStore = lastDay.filter((i) => i.type === 'PRODUCTION_HOUR').slice(-2);
lastDay.filter((i) => !viaStore.includes(i)).forEach((input, k) => { const { row, error } = Calc.buildEntry(input, all); if (error) throw new Error(`${LAST}: ${error}`); keep(row, LAST, k); });
const dir = new FakeDir('Mill sample data');
for (const ym of [...new Set(all.map((r) => Calc.monthOf(r.date)))]) dir.put(ym + '.csv', Csv.toCsv(all.filter((r) => Calc.monthOf(r.date) === ym)));
dir.put(Config.SETTINGS_FILE, Config.toText(Config.settings()));

// 2. Then through the app's own store: real backups/ and log.csv lines, a gate pass, one edit and one delete.
let clock = new Date(LAST + 'T11:40:00');
const store = createStore(dir, { now: () => (clock = new Date(clock.getTime() + 7 * 60000)) });
globalThis.crypto.randomUUID = uuid;
const saved = [];
for (const input of viaStore) saved.push(await store.add(input));
const input = passInput(LAST, (await store.load()).rows);
if (input) { await store.saveGatePass(input); passes++; }
// An hour's Choker count was typed wrong and fixed; a discarded-bags entry was added by mistake and deleted.
const hour = saved.at(-1);
const fix = Calc.inputFromRow(hour);
fix['bags.chokar.45'] = String(Number(fix['bags.chokar.45'] || 0) + 1);
await store.update(LAST, hour.id, fix);
const wrong = await store.add({ type: 'EMPTY_BAGS_DISCARDED', date: LAST, bags: '2', note: 'Entered by mistake' });
await store.remove(LAST, wrong.id);
// Maida 1st 30 kg bags are no longer packed: removed in Settings. The hours that have them keep them.
await store.saveSettings(Config.withoutSize(Config.settings(), Calc.productByLabel('Maida 1st'), 30), 'remove Maida 1st 30 kg bags');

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
const s = Calc.summarize(rows);
console.log(`${Object.keys(files).length} files, ${rows.length} rows: ${count('WHEAT_IN')} wheat bought, ${count('PRODUCTION_HOUR')} production hours, ${count('EMPTY_BAGS_SOLD')} bags sold, ${count('EMPTY_BAGS_DISCARDED')} discarded, ${count('STOCK_ADJUST')} stock corrections, ${passes} gate passes (${count('GATE_PASS')} item lines)`);
const hoursCk = rows.filter((r) => r.type === 'PRODUCTION_HOUR').map((r) => Calc.productionTotals(r).chokerPct);
console.log(`Choker % per hour: ${hoursCk.filter((x) => x >= 22 && x <= 28).length} of ${hoursCk.length} in 22-28%, ${hoursCk.filter((x) => x >= 30).length} at 30% or more, ${hoursCk.filter((x) => x < 22).length} under 22%, min ${Math.min(...hoursCk)} max ${Math.max(...hoursCk)}; days over 30%: ${Calc.dailySummary(rows).days.filter((d) => d.choker_pct >= 30).length}`);
console.log(`wheat used ${s.processed.kg} kg, packed ${s.produced.totalKg} kg in ${s.produced.bags} bags, recovery ${s.recoveryPct}%; wheat stock`, Calc.wheatStock(rows), 'empty bags', Calc.bagsInHand(rows), 'product stock', Calc.productStock(rows));
