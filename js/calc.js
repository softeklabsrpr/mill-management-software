// All the sums and entry rules for Mill Management Software, in one pure module.
// No DOM, no file access. A plain ES module: the page, the tests and the scripts all import it.

// v2.1.0 (D-050) adds Maida 2nd and Chokar fine, as on the mill's production sheet.
const PRODUCTS = ['Atta', 'Maida', 'Maida 2nd', 'Suji', 'Dalia', 'Chokar', 'Chokar fine'];
const PRODUCT_COLS = ['atta_kg', 'maida_kg', 'maida2_kg', 'suji_kg', 'dalia_kg', 'chokar_kg', 'chokar_fine_kg'];

// Gate pass columns (D-051): one CSV row per item line; the pass's own fields repeat on each line.
const PASS_COLS = ['pass_no', 'vehicle', 'driver', 'order_no', 'invoice_no', 'broker', 'filling_kg', 'rate_per_bag', 'kanta_kg'];

// CSV columns, in file order. New columns go at the end so existing positions never move.
// updated_at (D-038) is set when an entry is edited, blank otherwise. v2.1.0 columns come after it.
const COLUMNS = ['id', 'date', 'type', 'product', 'bags', 'weight_kg', 'rate_per_kg', 'amount', 'party', 'note', 'created_at',
  'atta_kg', 'maida_kg', 'suji_kg', 'dalia_kg', 'chokar_kg', 'updated_at', 'maida2_kg', 'chokar_fine_kg', ...PASS_COLS];

// Entry types the app can save (D-031, D-033, D-035).
const TYPES = {
  WHEAT_IN: { label: 'Wheat bought' },
  PRODUCTION: { label: 'Production' },
  EMPTY_BAGS_SOLD: { label: 'Empty bags sold' },
  EMPTY_BAGS_DISCARDED: { label: 'Empty bags discarded' },
  STOCK_ADJUST: { label: 'Product stock correction' },
  GATE_PASS: { label: 'Gate pass' },
};

// Types that may still be in a CSV but are no longer entered: shown in the grid, left out of
// every sum. SOLD is hidden for now (D-034); PROCESSED/PRODUCED were replaced by PRODUCTION (D-033).
const OLD_TYPES = {
  SOLD: { label: 'Product sold (hidden)' },
  PROCESSED: { label: 'Wheat processed (old)' },
  PRODUCED: { label: 'Product made (old)' },
};

const typeLabel = (t) => (TYPES[t] || OLD_TYPES[t] || { label: t }).label;

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const blank = (v) => v === undefined || v === null || String(v).trim() === '';

function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function monthOf(date) {
  return String(date).slice(0, 7);
}

// Field checks. Each returns an error message or null.
function wholeAboveZero(v, label) {
  if (blank(v)) return label + ' is required.';
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return label + ' must be more than 0.';
  if (!Number.isInteger(n)) return label + ' must be a whole number.';
  return null;
}

function aboveZero(v, label) {
  if (blank(v)) return label + ' is required.';
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return label + ' must be more than 0.';
  return null;
}

function zeroOrMore(v, label) {
  if (blank(v)) return null; // blank means 0
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return label + ' must be 0 or more.';
  return null;
}

// Price given EITHER as a rate per unit OR as the total; the other is worked out.
// input.price_by is 'rate' or 'total'. Without it, whichever one is filled is used.
// Returns { rate, amount } (numbers, 2 decimals) or { errors }.
function price(input, rateField, qty, unit) {
  const by = input.price_by || (!blank(input[rateField]) ? 'rate' : !blank(input.amount) ? 'total' : 'rate');
  if (by === 'rate') {
    const err = aboveZero(input[rateField], `Rate (₹ per ${unit})`);
    if (err) return { errors: { [rateField]: err } };
    const rate = num(input[rateField]);
    return { rate: round2(rate), amount: round2(qty * rate) };
  }
  const err = aboveZero(input.amount, 'Total price (₹)');
  if (err) return { errors: { amount: err } };
  const amount = num(input.amount);
  return { rate: qty > 0 ? round2(amount / qty) : 0, amount: round2(amount) };
}

// Wheat stock in hand: all wheat bought minus all wheat processed (bags and kg).
// Counts rows dated on or before uptoDate (YYYY-MM-DD); all rows if omitted.
function wheatStock(allRows, uptoDate) {
  let bags = 0, kg = 0;
  for (const r of allRows || []) {
    if (uptoDate && r.date > uptoDate) continue;
    if (r.type === 'WHEAT_IN') { bags += num(r.bags); kg += num(r.weight_kg); }
    else if (r.type === 'PRODUCTION') { bags -= num(r.bags); kg -= num(r.weight_kg); }
  }
  return { bags, kg: round2(kg) };
}

// Empty bags in hand: every processed wheat bag leaves one empty bag;
// minus bags sold and bags discarded. Across all months.
function bagsInHand(allRows, uptoDate) {
  let n = 0;
  for (const r of allRows || []) {
    if (uptoDate && r.date > uptoDate) continue;
    if (r.type === 'PRODUCTION') n += num(r.bags);
    else if (r.type === 'EMPTY_BAGS_SOLD' || r.type === 'EMPTY_BAGS_DISCARDED') n -= num(r.bags);
  }
  return n;
}

// Each product's share of the products total, in % (as the production sheet's PERCENTAGE block).
// byCol: a row or form input with atta_kg ... chokar_fine_kg. Returns { Atta: %, ... }.
function productShares(byCol) {
  byCol = byCol || {};
  const total = PRODUCT_COLS.reduce((t, c) => t + num(byCol[c]), 0);
  return Object.fromEntries(PRODUCTS.map((p, i) => [p, total > 0 ? round2((num(byCol[PRODUCT_COLS[i]]) / total) * 100) : 0]));
}

// Live numbers for the production form (and the grid): products total, wastage, yield %.
function productionTotals(input) {
  const processedKg = num(input && input.weight_kg);
  const productsKg = round2(PRODUCT_COLS.reduce((t, c) => t + num(input && input[c]), 0));
  return {
    productsKg,
    wastageKg: round2(processedKg - productsKg),
    yieldPct: processedKg > 0 ? round2((productsKg / processedKg) * 100) : 0,
  };
}

// The product a gate pass item is, by name (any case, extra spaces ignored), or null for other goods.
const productOf = (name) => PRODUCTS.find((p) => p.toLowerCase() === String(name || '').trim().replace(/\s+/g, ' ').toLowerCase()) || null;

// Product stock in kg (D-052): made (Production) + corrections (opening stock, counts) − sent out on gate passes.
// Counts rows dated on or before uptoDate; all rows if omitted. Returns { Atta: kg, ... }.
function productStock(allRows, uptoDate) {
  const out = Object.fromEntries(PRODUCTS.map((p) => [p, 0]));
  for (const r of allRows || []) {
    if (uptoDate && r.date > uptoDate) continue;
    if (r.type === 'PRODUCTION' || r.type === 'STOCK_ADJUST') PRODUCTS.forEach((p, i) => { out[p] += num(r[PRODUCT_COLS[i]]); });
    else if (r.type === 'GATE_PASS') { const p = productOf(r.product); if (p) out[p] -= num(r.weight_kg); }
  }
  for (const p of PRODUCTS) out[p] = round2(out[p]);
  return out;
}

// ---------- gate passes (D-051) ----------
// Saved gate passes from rows: one per pass number, its item lines in file order, newest first.
function gatePasses(rows) {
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
const nextPassNo = (allRows) => (allRows || []).reduce((m, r) => (r.type === 'GATE_PASS' ? Math.max(m, num(r.pass_no)) : m), 0) + 1;

// A line counts as left blank when it has no item, bags or rate (the filling is filled in by default).
const itemBlank = (it) => ['product', 'bags', 'rate_per_bag'].every((k) => blank(it && it[k]));
const text = (v) => (blank(v) ? '' : String(v).trim());

// Check a gate pass from the form and turn it into rows, one per item line.
// input: { date, pass_no, party, vehicle, driver, order_no, invoice_no, broker, kanta_kg, note, items: [{ product, bags, filling_kg, rate_per_bag }] }.
// Item lines left fully blank are skipped. editPassNo: the number of the pass being edited (it may keep its number).
// Returns { rows, errors, error, warnings, totals } like buildEntry; item errors are keyed "items.<i>.<field>".
function buildGatePass(input, allRows, editPassNo) {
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
      product: text(it.product).replace(/\s+/g, ' '), bags: String(bags), filling_kg: String(filling),
      weight_kg: String(round2(bags * filling)),
      rate_per_bag: blank(it.rate_per_bag) ? '' : String(rate),
      rate_per_kg: blank(it.rate_per_bag) || !filling ? '' : String(round2(rate / filling)),
      amount: blank(it.rate_per_bag) ? '' : String(round2(bags * rate)),
    });
    const p = productOf(row.product);
    if (p) row.product = p;
    totals.bags += bags; totals.kg += bags * filling; totals.amount += blank(it.rate_per_bag) ? 0 : bags * rate;
    rows.push(row);
  }
  totals.kg = round2(totals.kg); totals.amount = round2(totals.amount);
  // Stock warnings (do not block: the mill may have stock from before it used the app).
  const stock = productStock(others);
  const out = {};
  for (const r of rows) { const p = productOf(r.product); if (p) out[p] = (out[p] || 0) + num(r.weight_kg); }
  for (const [p, kgOut] of Object.entries(out)) if (round2(kgOut) > stock[p]) warnings.push(`Only ${stock[p]} kg of ${p} in stock; this pass sends ${round2(kgOut)} kg.`);
  const msgs = Object.values(errors);
  return msgs.length ? { errors, error: msgs[0], warnings, totals } : { rows, errors, error: null, warnings, totals };
}

// Form input for a saved gate pass (its rows), for Edit.
function passInput(pass) {
  const pick = (k) => pass[k] ?? '';
  return {
    date: pass.date, pass_no: pick('pass_no'), party: pick('party'), vehicle: pick('vehicle'), driver: pick('driver'), order_no: pick('order_no'),
    invoice_no: pick('invoice_no'), broker: pick('broker'), kanta_kg: pick('kanta_kg'), note: pick('note'),
    items: pass.items.map((r) => ({ product: r.product, bags: r.bags, filling_kg: r.filling_kg, rate_per_bag: r.rate_per_bag })),
  };
}

function emptyRow(input) {
  const row = {};
  for (const c of COLUMNS) row[c] = '';
  row.date = input.date;
  row.type = input.type;
  row.note = blank(input.note) ? '' : String(input.note).trim();
  return row;
}

// Check raw form input and turn it into a row to save.
// allRows (every saved row, all months) is needed for the empty-bag limit and the stock warning.
// editId: when editing a saved entry, its id; that row is left out of the stock and bags-in-hand
// counts (editing a sale of 10 with 5 in hand allows up to 15).
// Returns { row, errors, error, warnings }:
//   errors   { field: message } for the form to show inline; empty object when OK
//   error    the first error message (or null)
//   row      the row to save (only when there are no errors); id and created_at are added by the caller
//   warnings messages that do not block saving
function buildEntry(input, allRows, editId) {
  if (editId) allRows = (allRows || []).filter((r) => r.id !== editId);
  const errors = {};
  const warnings = [];
  const done = (row) => {
    const msgs = Object.values(errors);
    return msgs.length ? { errors, error: msgs[0], warnings } : { row, errors, error: null, warnings };
  };
  const set = (field, msg) => { if (msg && !errors[field]) errors[field] = msg; };

  if (!input || !TYPES[input.type] || input.type === 'GATE_PASS') {
    set('type', input && input.type === 'SOLD' ? 'Product sales are turned off for now.' : input && input.type === 'GATE_PASS' ? 'Gate passes are saved from the Gate pass page.' : 'Pick an entry type.');
    return done();
  }
  if (!isValidDate(input.date)) set('date', 'Enter a valid date.');
  const row = emptyRow(input);

  switch (input.type) {
    case 'WHEAT_IN': {
      set('bags', wholeAboveZero(input.bags, 'Bags'));
      set('weight_kg', aboveZero(input.weight_kg, 'Weight (kg)'));
      const kg = num(input.weight_kg);
      if (!errors.weight_kg) {
        const p = price(input, 'rate_per_kg', kg, 'kg');
        if (p.errors) Object.assign(errors, p.errors);
        else { row.rate_per_kg = String(p.rate); row.amount = String(p.amount); }
      }
      row.bags = String(num(input.bags));
      row.weight_kg = String(kg);
      row.party = blank(input.party) ? '' : String(input.party).trim();
      break;
    }
    case 'PRODUCTION': {
      set('bags', wholeAboveZero(input.bags, 'Bags processed'));
      set('weight_kg', aboveZero(input.weight_kg, 'Wheat processed (kg)'));
      PRODUCTS.forEach((p, i) => set(PRODUCT_COLS[i], zeroOrMore(input[PRODUCT_COLS[i]], p + ' (kg)')));
      const t = productionTotals(input);
      const productErr = PRODUCT_COLS.some((c) => errors[c]);
      if (!productErr && t.productsKg <= 0) set('products', 'Enter the kg made of at least one product.');
      if (!productErr && !errors.weight_kg && t.productsKg > num(input.weight_kg)) {
        set('products', `Products total (${t.productsKg} kg) is more than the wheat processed (${num(input.weight_kg)} kg).`);
      }
      const stock = wheatStock(allRows);
      if (!errors.bags && num(input.bags) > stock.bags) warnings.push(`Only ${stock.bags} bags of wheat in stock; this uses ${num(input.bags)}.`);
      if (!errors.weight_kg && num(input.weight_kg) > stock.kg) warnings.push(`Only ${stock.kg} kg of wheat in stock; this uses ${num(input.weight_kg)} kg.`);
      row.bags = String(num(input.bags));
      row.weight_kg = String(num(input.weight_kg));
      PRODUCT_COLS.forEach((c) => { row[c] = String(num(input[c])); });
      break;
    }
    case 'EMPTY_BAGS_SOLD':
    case 'EMPTY_BAGS_DISCARDED': {
      const inHand = bagsInHand(allRows);
      set('bags', wholeAboveZero(input.bags, 'Bags'));
      if (!errors.bags && num(input.bags) > inHand) set('bags', `Only ${inHand} empty bags in hand.`);
      row.bags = String(num(input.bags));
      if (input.type === 'EMPTY_BAGS_SOLD') {
        // Stored as bags + amount; rate_per_kg stays blank (D-028). Rate per bag = amount ÷ bags.
        if (!errors.bags) {
          const p = price(input, 'rate_per_bag', num(input.bags), 'bag');
          if (p.errors) Object.assign(errors, p.errors);
          else row.amount = String(p.amount);
        }
        row.party = blank(input.party) ? '' : String(input.party).trim();
      }
      break;
    }
    case 'STOCK_ADJUST': {
      // Opening stock or a stock count (D-052): kg to add (or, with a minus, take off) per product.
      PRODUCTS.forEach((p, i) => {
        const v = input[PRODUCT_COLS[i]];
        if (!blank(v) && !Number.isFinite(Number(v))) set(PRODUCT_COLS[i], p + ' (kg) must be a number.');
      });
      if (!PRODUCT_COLS.some((c) => errors[c]) && PRODUCT_COLS.every((c) => num(input[c]) === 0)) set('products', 'Enter the kg of at least one product.');
      PRODUCT_COLS.forEach((c) => { row[c] = String(num(input[c])); });
      break;
    }
  }
  return done(row);
}

// Plain names for the saved columns, used in "what will change" and the change log.
const FIELD_LABELS = {
  type: 'Type', product: 'Product', bags: 'Bags', weight_kg: 'Kg', rate_per_kg: 'Rate ₹/kg', amount: 'Amount ₹', party: 'Supplier / buyer', note: 'Note',
  ...Object.fromEntries(PRODUCTS.map((p, i) => [PRODUCT_COLS[i], p + ' kg'])),
  pass_no: 'Gate pass no.', vehicle: 'Vehicle', driver: 'Driver', order_no: 'Order no.', invoice_no: 'Invoice no.', broker: 'Broker',
  filling_kg: 'Filling kg/bag', rate_per_bag: 'Rate ₹/bag', kanta_kg: 'Kanta kg',
};
const DATA_COLS = Object.keys(FIELD_LABELS);

// The saved fields that differ between two versions of a row: [{ col, label, before, after }].
// In number columns 0 and blank (and 25 and 25.0) count as the same: a blank product kg is saved as 0.
const NUM_COLS = new Set(['bags', 'weight_kg', 'rate_per_kg', 'amount', ...PRODUCT_COLS, 'filling_kg', 'rate_per_bag', 'kanta_kg']);
function changedFields(a = {}, b = {}) {
  const same = (c, x, y) => String(x ?? '') === String(y ?? '') || (NUM_COLS.has(c) && num(x) === num(y));
  return DATA_COLS.filter((c) => !same(c, a[c], b[c])).map((c) => ({ col: c, label: FIELD_LABELS[c], before: a[c] ?? '', after: b[c] ?? '' }));
}

// One line naming the non-empty fields of a row, e.g. "Bags 10; Kg 500; Rate ₹/kg 25".
const describeFields = (row) => DATA_COLS.filter((c) => c !== 'type' && !blank(row[c]) && !(PRODUCT_COLS.includes(c) && num(row[c]) === 0))
  .map((c) => `${FIELD_LABELS[c]} ${row[c]}`).join('; ');

// Whether a saved row can be edited (D-038): only the current types. Old SOLD/PROCESSED/PRODUCED
// rows can only be deleted.
const canEdit = (row) => !!(row && row.id && TYPES[row.type]);

// Form input that gives back the saved row when passed to buildEntry: used to prefill Edit.
// The price is shown the way that reproduces the saved total exactly (rate if rate × qty gives
// the total, otherwise the total itself).
function inputFromRow(row) {
  const input = { type: row.type, date: row.date, bags: row.bags, note: row.note };
  const byRate = (qty, rate) => (qty > 0 && round2(qty * rate) === num(row.amount) ? 'rate' : 'total');
  switch (row.type) {
    case 'WHEAT_IN': {
      const price_by = byRate(num(row.weight_kg), num(row.rate_per_kg));
      return { ...input, weight_kg: row.weight_kg, party: row.party, price_by, ...(price_by === 'rate' ? { rate_per_kg: row.rate_per_kg } : { amount: row.amount }) };
    }
    case 'PRODUCTION': {
      const out = { ...input, weight_kg: row.weight_kg };
      PRODUCT_COLS.forEach((c) => { out[c] = num(row[c]) ? row[c] : ''; }); // 0 shows as blank (= 0)
      return out;
    }
    case 'STOCK_ADJUST': {
      const out = { type: row.type, date: row.date, note: row.note };
      PRODUCT_COLS.forEach((c) => { out[c] = num(row[c]) ? row[c] : ''; });
      return out;
    }
    case 'EMPTY_BAGS_SOLD': {
      const rate = num(row.bags) ? round2(num(row.amount) / num(row.bags)) : 0;
      const price_by = byRate(num(row.bags), rate);
      return { ...input, party: row.party, price_by, ...(price_by === 'rate' ? { rate_per_bag: String(rate) } : { amount: row.amount }) };
    }
    default:
      return input;
  }
}

// Summary for a set of rows (one day, or one month). Old/hidden types (OLD_TYPES) are left out.
function summarize(rows) {
  const s = {
    wheatIn: { bags: 0, kg: 0, amount: 0 },
    processed: { bags: 0, kg: 0 },
    produced: { byProduct: Object.fromEntries(PRODUCTS.map((p) => [p, 0])), totalKg: 0 },
    wastageKg: 0,
    yieldPct: 0,
    emptyBagsSold: { bags: 0, amount: 0 },
    emptyBagsDiscarded: { bags: 0 },
    gatePasses: { passes: 0, bags: 0, kg: 0, amount: 0 },
  };
  const passKeys = new Set();
  for (const r of rows) {
    const bags = num(r.bags), kg = num(r.weight_kg), amount = num(r.amount);
    switch (r.type) {
      case 'WHEAT_IN':
        s.wheatIn.bags += bags; s.wheatIn.kg += kg; s.wheatIn.amount += amount; break;
      case 'PRODUCTION':
        s.processed.bags += bags; s.processed.kg += kg;
        PRODUCTS.forEach((p, i) => { s.produced.byProduct[p] += num(r[PRODUCT_COLS[i]]); });
        break;
      case 'EMPTY_BAGS_SOLD':
        s.emptyBagsSold.bags += bags; s.emptyBagsSold.amount += amount; break;
      case 'EMPTY_BAGS_DISCARDED':
        s.emptyBagsDiscarded.bags += bags; break;
      case 'GATE_PASS':
        passKeys.add(r.date + '#' + r.pass_no);
        s.gatePasses.bags += bags; s.gatePasses.kg += kg; s.gatePasses.amount += amount; break;
    }
  }
  s.gatePasses.passes = passKeys.size;
  s.gatePasses.kg = round2(s.gatePasses.kg); s.gatePasses.amount = round2(s.gatePasses.amount);
  // Round once at the end so float noise does not show (0.1 + 0.2 etc).
  s.wheatIn.kg = round2(s.wheatIn.kg); s.wheatIn.amount = round2(s.wheatIn.amount);
  s.processed.kg = round2(s.processed.kg);
  for (const p of PRODUCTS) s.produced.byProduct[p] = round2(s.produced.byProduct[p]);
  s.produced.totalKg = round2(PRODUCTS.reduce((t, p) => t + s.produced.byProduct[p], 0));
  s.emptyBagsSold.amount = round2(s.emptyBagsSold.amount);
  s.wastageKg = round2(s.processed.kg - s.produced.totalKg);
  s.yieldPct = s.processed.kg > 0 ? round2((s.produced.totalKg / s.processed.kg) * 100) : 0;
  return s;
}

// One flat line of numbers from summarize(): what the "By day" table shows per date (D-043).
function flatSummary(s) {
  const out = {
    wheat_bags: s.wheatIn.bags, wheat_kg: s.wheatIn.kg, wheat_amount: s.wheatIn.amount,
    prod_bags: s.processed.bags, prod_kg: s.processed.kg,
    products_kg: s.produced.totalKg, wastage_kg: s.wastageKg, yield_pct: s.yieldPct,
    bags_sold: s.emptyBagsSold.bags, bags_sold_amount: s.emptyBagsSold.amount, bags_discarded: s.emptyBagsDiscarded.bags,
    gp_passes: s.gatePasses.passes, gp_bags: s.gatePasses.bags, gp_kg: s.gatePasses.kg, gp_amount: s.gatePasses.amount,
  };
  PRODUCTS.forEach((p, i) => { out[PRODUCT_COLS[i]] = s.produced.byProduct[p]; });
  return out;
}

// Rows -> one summary line per date, newest first, plus the total of all of them (D-043).
// Only the current types (TYPES) count; old SOLD/PROCESSED/PRODUCED rows are not in any day or
// the total, and come back in oldRows so the screen can still show and delete them.
// A date with only old rows gets no day line. Each day has entries: how many current rows.
function dailySummary(rows) {
  const byDate = new Map();
  const oldRows = [];
  for (const r of rows || []) {
    if (!TYPES[r.type]) { oldRows.push(r); continue; }
    if (!byDate.has(r.date)) byDate.set(r.date, []);
    byDate.get(r.date).push(r);
  }
  const days = [...byDate.keys()].sort().reverse()
    .map((date) => ({ date, entries: byDate.get(date).length, ...flatSummary(summarize(byDate.get(date))) }));
  const current = [].concat(...byDate.values());
  return { days, total: { entries: current.length, ...flatSummary(summarize(current)) }, oldRows: sortNewestFirst(oldRows) };
}

function lastDayOfMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

function prevMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

// Local calendar date as YYYY-MM-DD.
function localDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Newest first: by date, then by when it was entered.
function sortNewestFirst(rows) {
  return rows.slice().sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at));
}

export {
  COLUMNS, PRODUCTS, PRODUCT_COLS, TYPES, OLD_TYPES, typeLabel, round2, isValidDate, monthOf,
  buildEntry, canEdit, inputFromRow, FIELD_LABELS, changedFields, describeFields, productionTotals, summarize, dailySummary, wheatStock, bagsInHand, lastDayOfMonth, prevMonth, localDate, sortNewestFirst,
  PASS_COLS, productShares, productOf, productStock, gatePasses, nextPassNo, buildGatePass, passInput,
};

export default {
  COLUMNS, PRODUCTS, PRODUCT_COLS, TYPES, OLD_TYPES, typeLabel, round2, isValidDate, monthOf,
  buildEntry, canEdit, inputFromRow, FIELD_LABELS, changedFields, describeFields, productionTotals, summarize, dailySummary, wheatStock, bagsInHand, lastDayOfMonth, prevMonth, localDate, sortNewestFirst,
  PASS_COLS, productShares, productOf, productStock, gatePasses, nextPassNo, buildGatePass, passInput,
};
