// The entry rules: check what the forms give and turn it into a row to save, and back again for Edit.
// Pure JS; the forms run these live and the store runs them again when it saves.
import { PRODUCTS, PRODUCT_COLS, PRODUCT_LIST, productByLabel, bagField, bagFieldOf, formatBags, parseBags, bagTotals } from './products.js';
import { TYPES, num, round2, blank, text, isValidDate, emptyRow, hourIndex, hourValue, hourLabel, wholeAboveZero, aboveZero, zeroOrMore, wholeOrBlank } from './rows.js';
import { wheatStock, bagsInHand } from './sums.js';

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

// The bag counts in form input ("bags.atta.25": "20"), as bags by size. Every bag-size box the form has counts: the
// sizes in Settings and, when editing, the row's own sizes even if one was removed from Settings since (D-061).
// Only current products are taken. set(field, message) gets each bad count; minus: a stock correction may take bags off.
export function bagsFromInput(input, set = () => {}, minus = false) {
  const out = {};
  for (const [f, v] of Object.entries(input || {})) {
    const b = bagFieldOf(f);
    if (!b || b.p.retired) continue;
    const err = wholeOrBlank(v, `${b.p.label} ${b.size} kg`, minus);
    if (err) { set(f, err); continue; }
    if (num(v)) (out[b.p.label] = out[b.p.label] || {})[String(b.size)] = num(v);
  }
  return out;
}

// Write bags by size into a row: the bags_by_size column and each product's kg (Σ bags × kg per bag).
function putBags(row, bySize) {
  const { kg } = bagTotals(bySize);
  PRODUCTS.forEach((p, i) => { row[PRODUCT_COLS[i]] = productByLabel(p).retired ? '' : String(round2(kg[p] || 0)); });
  row.bags_by_size = formatBags(bySize);
}

/**
 * Check raw form input and turn it into a row to save.
 * allRows (every saved row, all months) is needed for the empty-bag limit, the hour check and the stock warning.
 * editId: when editing a saved entry, its id; that row is left out of those counts (editing a sale of 10 with 5 in
 * hand allows up to 15).
 * Returns { row, errors, error, warnings }: errors { field: message } for the form (empty when OK), error the first
 * message or null, row only when there are no errors (id and created_at are added by the caller), warnings do not block.
 */
export function buildEntry(input, allRows = [], editId) {
  if (editId) allRows = (allRows || []).filter((r) => r.id !== editId);
  const errors = {};
  const warnings = [];
  const done = (row) => {
    const msgs = Object.values(errors);
    return msgs.length ? { errors, error: msgs[0], warnings } : { row, errors, error: null, warnings };
  };
  const set = (field, msg) => { if (msg && !errors[field]) errors[field] = msg; };

  const t = input && TYPES[input.type];
  if (!t || t.entered === false || input.type === 'GATE_PASS') {
    set('type', !input ? 'Pick an entry type.'
      : input.type === 'SOLD' ? 'Product sales are turned off for now.'
        : input.type === 'GATE_PASS' ? 'Gate passes are saved from the Gate pass page.'
          : input.type === 'PRODUCTION' ? 'Production is entered by the hour now.' : 'Pick an entry type.');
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
      row.party = text(input.party);
      break;
    }
    case 'PRODUCTION_HOUR': {
      // One hour of the shift (D-054): bags packed of each size; wheat used is optional (D-056).
      const hour = hourIndex(input.hour);
      if (hour == null) set('hour', 'Pick the hour.');
      else if (!errors.date && allRows.some((r) => r.type === 'PRODUCTION_HOUR' && r.date === input.date && hourIndex(r.hour) === hour)) {
        set('hour', `Production for ${hourLabel(hour)} on this date is already saved. Edit that hour instead.`);
      }
      set('weight_kg', zeroOrMore(input.weight_kg, 'Wheat used (kg)'));
      set('bags', wholeOrBlank(input.bags, 'Wheat used (bags)'));
      const bySize = bagsFromInput(input, set);
      if (!Object.keys(errors).some((k) => k.startsWith('bags.')) && !Object.keys(bySize).length) set('products', 'Enter the bags packed of at least one product.');
      const stock = wheatStock(allRows);
      if (!errors.bags && num(input.bags) > Math.max(stock.bags, 0)) warnings.push(`Only ${stock.bags} bags of wheat in stock; this hour uses ${num(input.bags)}.`);
      if (!errors.weight_kg && num(input.weight_kg) > Math.max(stock.kg, 0)) warnings.push(`Only ${stock.kg} kg of wheat in stock; this hour uses ${num(input.weight_kg)} kg.`);
      row.hour = hour == null ? '' : hourValue(hour);
      row.bags = blank(input.bags) ? '' : String(num(input.bags));
      row.weight_kg = blank(input.weight_kg) ? '' : String(num(input.weight_kg));
      putBags(row, bySize);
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
        row.party = text(input.party);
      }
      break;
    }
    case 'STOCK_ADJUST': {
      // Opening stock or a stock count (D-052, by bag size from v3, D-057): bags to add, or with a minus to take off.
      const bySize = bagsFromInput(input, set, true);
      if (!Object.keys(errors).some((k) => k.startsWith('bags.')) && !Object.keys(bySize).length) set('products', 'Enter the bags of at least one product.');
      putBags(row, bySize);
      break;
    }
  }
  return done(row);
}

// Plain names for the saved columns, used in "what will change" and the change log.
export const FIELD_LABELS = {
  type: 'Type', product: 'Product', hour: 'Hour', bags: 'Bags', weight_kg: 'Kg', rate_per_kg: 'Rate ₹/kg', amount: 'Amount ₹', party: 'Supplier / buyer', note: 'Note',
  ...Object.fromEntries(PRODUCTS.map((p, i) => [PRODUCT_COLS[i], p + ' kg'])),
  pass_no: 'Gate pass no.', vehicle: 'Vehicle', driver: 'Driver', order_no: 'Order no.', invoice_no: 'Invoice no.', broker: 'Broker',
  filling_kg: 'Filling kg/bag', rate_per_bag: 'Rate ₹/bag', kanta_kg: 'Kanta kg',
};
const DATA_COLS = Object.keys(FIELD_LABELS);
// In number columns 0 and blank (and 25 and 25.0) count as the same: a blank product kg is saved as 0.
const NUM_COLS = new Set(['bags', 'weight_kg', 'rate_per_kg', 'amount', ...PRODUCT_COLS, 'filling_kg', 'rate_per_bag', 'kanta_kg']);
const bagLabel = (p, s) => `${p} ${s} kg bags`;

// The saved fields that differ between two versions of a row: [{ col, label, before, after }].
// Bags by size are listed one size at a time ("Atta 25 kg bags: 20 → 22"), before the kg they add up to.
export function changedFields(a = {}, b = {}) {
  const same = (c, x, y) => String(x ?? '') === String(y ?? '') || (NUM_COLS.has(c) && num(x) === num(y));
  const out = [];
  const ba = parseBags(a.bags_by_size), bb = parseBags(b.bags_by_size);
  for (const p of PRODUCT_LIST) {
    const sizes = new Set([...Object.keys(ba[p.label] || {}), ...Object.keys(bb[p.label] || {})]);
    for (const s of [...sizes].sort((x, y) => y - x)) {
      const x = (ba[p.label] || {})[s] || 0, y = (bb[p.label] || {})[s] || 0;
      if (x !== y) out.push({ col: 'bags_by_size', label: bagLabel(p.label, s), before: x ? String(x) : '', after: y ? String(y) : '' });
    }
  }
  return [...out, ...DATA_COLS.filter((c) => !same(c, a[c], b[c])).map((c) => ({ col: c, label: FIELD_LABELS[c], before: a[c] ?? '', after: b[c] ?? '' }))];
}

// One line naming the non-empty fields of a row, e.g. "Bags 10; Kg 500; Rate ₹/kg 25" (and "Atta 25 kg × 20" for bags).
export function describeFields(row) {
  const bags = Object.entries(parseBags(row.bags_by_size)).flatMap(([p, sizes]) => Object.entries(sizes).map(([s, n]) => `${p} ${s} kg × ${n}`));
  const fields = DATA_COLS.filter((c) => c !== 'type' && !blank(row[c]) && !(PRODUCT_COLS.includes(c) && num(row[c]) === 0))
    .map((c) => `${FIELD_LABELS[c]} ${row[c]}`);
  return [...bags, ...fields].join('; ');
}

// Whether a saved row can be edited (D-038). Old SOLD/PROCESSED/PRODUCED rows, v2's whole-day production and
// kg-only stock corrections (D-055) can only be deleted; gate passes are edited on their own page.
export const canEdit = (row) => !!(row && row.id && TYPES[row.type] && TYPES[row.type].entered !== false
  && !(row.type === 'STOCK_ADJUST' && blank(row.bags_by_size)));

// Form input that gives back the saved row when passed to buildEntry: used to prefill Edit.
// The price is shown the way that reproduces the saved total exactly (rate if rate × qty gives the total, else the total).
export function inputFromRow(row) {
  const input = { type: row.type, date: row.date, bags: row.bags, note: row.note };
  const byRate = (qty, rate) => (qty > 0 && round2(qty * rate) === num(row.amount) ? 'rate' : 'total');
  const bagInputs = () => Object.fromEntries(Object.entries(parseBags(row.bags_by_size)).flatMap(([p, sizes]) =>
    Object.entries(sizes).map(([s, n]) => [bagField(productByLabel(p), s), String(n)])));
  switch (row.type) {
    case 'WHEAT_IN': {
      const price_by = byRate(num(row.weight_kg), num(row.rate_per_kg));
      return { ...input, weight_kg: row.weight_kg, party: row.party, price_by, ...(price_by === 'rate' ? { rate_per_kg: row.rate_per_kg } : { amount: row.amount }) };
    }
    case 'PRODUCTION_HOUR':
      return { ...input, hour: row.hour, weight_kg: row.weight_kg, ...bagInputs() };
    case 'STOCK_ADJUST':
      return { type: row.type, date: row.date, note: row.note, ...bagInputs() };
    case 'EMPTY_BAGS_SOLD': {
      const rate = num(row.bags) ? round2(num(row.amount) / num(row.bags)) : 0;
      const price_by = byRate(num(row.bags), rate);
      return { ...input, party: row.party, price_by, ...(price_by === 'rate' ? { rate_per_bag: String(rate) } : { amount: row.amount }) };
    }
    default:
      return input;
  }
}
