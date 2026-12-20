// Gate pass rules (D-051): one CSV row per item line; the pass's own fields repeat on each of its lines. Pure JS.
import { productOf, itemName } from './products.js';
import { num, round2, blank, text, isValidDate, emptyRow, wholeAboveZero, aboveZero, zeroOrMore } from './rows.js';
import { bagStock, bagStart } from './sums.js';

// Saved gate passes from rows: one per pass number, its item lines in file order, newest first.
export function gatePasses(rows) {
  const by = new Map();
  for (const r of rows || []) {
    if (r.type !== 'GATE_PASS') continue;
    const key = r.date + '#' + r.pass_no;
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(r);
  }
  return [...by.values()].map((items) => {
    const f = items[0];
    return {
      pass_no: f.pass_no, date: f.date, party: f.party, vehicle: f.vehicle, driver: f.driver, order_no: f.order_no,
      invoice_no: f.invoice_no, broker: f.broker, kanta_kg: f.kanta_kg, note: f.note, created_at: f.created_at, items,
      bags: items.reduce((t, r) => t + num(r.bags), 0),
      kg: round2(items.reduce((t, r) => t + num(r.weight_kg), 0)),
      amount: round2(items.reduce((t, r) => t + num(r.amount), 0)),
    };
  }).sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at) || num(b.pass_no) - num(a.pass_no));
}

// The next gate pass number: one more than the highest saved, or 1.
export const nextPassNo = (allRows) => (allRows || []).reduce((m, r) => (r.type === 'GATE_PASS' ? Math.max(m, num(r.pass_no)) : m), 0) + 1;

// A line counts as left blank when it has no item, bags or rate (the filling is filled in by default).
const itemBlank = (it) => ['product', 'bags', 'rate_per_bag'].every((k) => blank(it && it[k]));

/**
 * Check a gate pass from the form and turn it into rows, one per item line.
 * input: { date, pass_no, party, vehicle, driver, order_no, invoice_no, broker, kanta_kg, note, items: [{ product, bags, filling_kg, rate_per_bag }] }.
 * Item lines left fully blank are skipped. editPassNo: the number of the pass being edited (it may keep its number).
 * Returns { rows, errors, error, warnings, totals }; item errors are keyed "items.<i>.<field>".
 */
export function buildGatePass(input, allRows, editPassNo) {
  const others = (allRows || []).filter((r) => !(editPassNo != null && r.type === 'GATE_PASS' && r.pass_no === String(editPassNo) && r.date === input.date));
  const errors = {};
  const warnings = [];
  const set = (field, msg) => { if (msg && !errors[field]) errors[field] = msg; };
  if (!isValidDate(input.date)) set('date', 'Enter a valid date.');
  set('pass_no', wholeAboveZero(input.pass_no, 'Gate pass number'));
  if (!errors.pass_no && others.some((r) => r.type === 'GATE_PASS' && num(r.pass_no) === num(input.pass_no))) set('pass_no', `Gate pass ${num(input.pass_no)} is already saved. Use another number.`);
  if (blank(input.party)) set('party', 'Party name is required.');
  set('kanta_kg', zeroOrMore(input.kanta_kg, 'Kanta weight (kg)'));
  const lines = (input.items || []).map((it, i) => ({ it, i })).filter((x) => !itemBlank(x.it));
  if (!lines.length) set('items', 'Enter at least one item.');
  const rows = [];
  const totals = { bags: 0, kg: 0, amount: 0 };
  for (const { it, i } of lines) {
    const k = (f) => `items.${i}.${f}`;
    if (blank(it.product)) set(k('product'), 'Item is required.');
    set(k('bags'), wholeAboveZero(it.bags, 'Bags'));
    set(k('filling_kg'), aboveZero(it.filling_kg, 'Filling (kg per bag)'));
    set(k('rate_per_bag'), zeroOrMore(it.rate_per_bag, 'Rate (₹ per bag)'));
    const bags = num(it.bags), filling = num(it.filling_kg), rate = num(it.rate_per_bag);
    const row = emptyRow({ date: input.date, type: 'GATE_PASS', note: input.note });
    Object.assign(row, {
      pass_no: String(num(input.pass_no)), party: text(input.party), vehicle: text(input.vehicle), driver: text(input.driver),
      order_no: text(input.order_no), invoice_no: text(input.invoice_no), broker: text(input.broker),
      kanta_kg: blank(input.kanta_kg) ? '' : String(num(input.kanta_kg)),
      // A product is saved under its current name (an old "Chokar" becomes "Choker"); other goods as typed.
      product: productOf(it.product) || text(it.product).replace(/\s+/g, ' '), bags: String(bags), filling_kg: String(filling),
      weight_kg: String(round2(bags * filling)),
      rate_per_bag: blank(it.rate_per_bag) ? '' : String(rate),
      rate_per_kg: blank(it.rate_per_bag) || !filling ? '' : String(round2(rate / filling)),
      amount: blank(it.rate_per_bag) ? '' : String(round2(bags * rate)),
    });
    totals.bags += bags; totals.kg += bags * filling; totals.amount += blank(it.rate_per_bag) ? 0 : bags * rate;
    rows.push(row);
  }
  totals.kg = round2(totals.kg); totals.amount = round2(totals.amount);
  // Stock warnings, per product and bag size (D-057). They do not block: the mill may have stock it has not counted in yet.
  // A folder with no bags by size yet (a v2 folder before its first hour or count) has no bag stock to warn about.
  const stock = bagStock(others);
  const out = {};
  for (const r of rows) {
    const p = productOf(r.product);
    if (p && num(r.filling_kg) > 0) { const key = p + '|' + num(r.filling_kg); out[key] = (out[key] || 0) + num(r.bags); }
  }
  for (const [key, n] of bagStart(others) ? Object.entries(out) : []) {
    const [p, size] = key.split('|');
    const have = (stock[p] || {})[size] || 0;
    if (n > have) warnings.push(`Only ${Math.max(have, 0)} bags of ${p} ${size} kg in stock; this pass sends ${n}.`);
  }
  const msgs = Object.values(errors);
  return msgs.length ? { errors, error: msgs[0], warnings, totals } : { rows, errors, error: null, warnings, totals };
}

// Form input for a saved gate pass (its rows), for Edit.
export function passInput(pass) {
  const pick = (k) => pass[k] ?? '';
  return {
    date: pass.date, pass_no: pick('pass_no'), party: pick('party'), vehicle: pick('vehicle'), driver: pick('driver'), order_no: pick('order_no'),
    invoice_no: pick('invoice_no'), broker: pick('broker'), kanta_kg: pick('kanta_kg'), note: pick('note'),
    items: pass.items.map((r) => ({ product: itemName(r.product), bags: r.bags, filling_kg: r.filling_kg, rate_per_bag: r.rate_per_bag })),
  };
}
