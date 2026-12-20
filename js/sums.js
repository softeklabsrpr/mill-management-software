// Stock and summaries: everything worked out from saved rows. Pure JS (no DOM, no files).
import { PRODUCTS, PRODUCT_COLS, CHOKER, productOf, parseBags, addBags, bagTotals } from './products.js';
import { TYPES, PRODUCTION_TYPES, num, round2, sortNewestFirst } from './rows.js';

const isProduction = (r) => PRODUCTION_TYPES.includes(r.type);
const upTo = (rows, date) => (rows || []).filter((r) => !date || r.date <= date);
const byProductOf = (r) => Object.fromEntries(PRODUCTS.map((p, i) => [p, num(r[PRODUCT_COLS[i]])]));

// Wheat stock in hand: all wheat bought minus all wheat used (bags and kg), on or before uptoDate (all rows if omitted).
// Production hours with no wheat entered take nothing off (D-056).
export function wheatStock(allRows, uptoDate) {
  let bags = 0, kg = 0;
  for (const r of upTo(allRows, uptoDate)) {
    if (r.type === 'WHEAT_IN') { bags += num(r.bags); kg += num(r.weight_kg); }
    else if (isProduction(r)) { bags -= num(r.bags); kg -= num(r.weight_kg); }
  }
  return { bags, kg: round2(kg) };
}

// Empty bags in hand: every wheat bag used leaves one empty bag; minus bags sold and discarded. Across all months.
export function bagsInHand(allRows, uptoDate) {
  let n = 0;
  for (const r of upTo(allRows, uptoDate)) {
    if (isProduction(r)) n += num(r.bags);
    else if (r.type === 'EMPTY_BAGS_SOLD' || r.type === 'EMPTY_BAGS_DISCARDED') n -= num(r.bags);
  }
  return n;
}

// Each product's share of the products total, in % (the production sheet's PERCENTAGE block). byProduct: { Atta: kg, ... }.
export function productShares(byProduct) {
  const total = PRODUCTS.reduce((t, p) => t + num(byProduct && byProduct[p]), 0);
  return Object.fromEntries(PRODUCTS.map((p) => [p, total > 0 ? round2((num(byProduct[p]) / total) * 100) : 0]));
}

// Choker % (D-059): Choker Mota + Choker Fine as a share of all products packed. The mill watches it per hour: an
// hour at or over the limit (Settings, 30% by default) shows in red, a sign the mill is not being run properly.
export function chokerPct(byProduct) {
  const total = PRODUCTS.reduce((t, p) => t + num(byProduct && byProduct[p]), 0);
  return total > 0 ? round2((CHOKER.reduce((t, p) => t + num(byProduct[p]), 0) / total) * 100) : 0;
}
export const chokerOver = (pct, limit) => num(pct) > 0 && num(pct) >= num(limit);

// One production row (an hour, or an old whole day): kg made, bags packed, each product's share %, Choker %, wastage and recovery.
// Recovery % = products kg ÷ wheat kg; with no wheat entered, recovery and wastage are 0 (shown as –).
export function productionTotals(row) {
  const wheatKg = num(row && row.weight_kg);
  const productsKg = round2(PRODUCT_COLS.reduce((t, c) => t + num(row && row[c]), 0));
  const bags = Object.values(bagTotals(parseBags(row && row.bags_by_size)).bags).reduce((a, b) => a + b, 0);
  const by = row ? byProductOf(row) : {};
  return {
    productsKg, bags, shares: productShares(by), chokerPct: chokerPct(by),
    wastageKg: wheatKg > 0 ? round2(wheatKg - productsKg) : 0,
    recoveryPct: wheatKg > 0 ? round2((productsKg / wheatKg) * 100) : 0,
  };
}

// Product stock in kg (D-052): made + corrections − sent out on gate passes (items named like a product).
// On or before uptoDate; all rows if omitted. Returns { Atta: kg, ... }.
export function productStock(allRows, uptoDate) {
  const out = Object.fromEntries(PRODUCTS.map((p) => [p, 0]));
  for (const r of upTo(allRows, uptoDate)) {
    if (isProduction(r) || r.type === 'STOCK_ADJUST') PRODUCTS.forEach((p, i) => { out[p] += num(r[PRODUCT_COLS[i]]); });
    else if (r.type === 'GATE_PASS') { const p = productOf(r.product); if (p) out[p] -= num(r.weight_kg); }
  }
  for (const p of PRODUCTS) out[p] = round2(out[p]);
  return out;
}

// Product stock in bags of each size (D-057): bags packed by the hour + bag corrections − gate pass items of that
// product and filling. Old (before v3) production and kg-only corrections have no bag sizes, so they are only in the
// kg; and the count by size starts on the first day that has bags by size, so gate passes sent out of old (kg-only)
// stock do not push it below zero. Returns {} until then.
export function bagStock(allRows, uptoDate) {
  const rows = upTo(allRows, uptoDate);
  const start = bagStart(rows);
  const out = {};
  if (!start) return out;
  for (const r of rows) {
    if (r.type === 'PRODUCTION_HOUR' || r.type === 'STOCK_ADJUST') addBags(out, parseBags(r.bags_by_size));
    else if (r.type === 'GATE_PASS' && r.date >= start) {
      const p = productOf(r.product);
      if (p && num(r.filling_kg) > 0) addBags(out, { [p]: { [String(num(r.filling_kg))]: num(r.bags) } }, -1);
    }
  }
  return out;
}

// The first date with bags by size (an hour of production or a bag count), or '' if none.
export function bagStart(rows) {
  let start = '';
  for (const r of rows) if (String(r.bags_by_size || '').trim() && (!start || r.date < start)) start = r.date;
  return start;
}

// Summary for a set of rows (one day, or one month). Old/hidden types (OLD_TYPES) are left out.
export function summarize(rows) {
  const s = {
    wheatIn: { bags: 0, kg: 0, amount: 0 },
    processed: { bags: 0, kg: 0 },
    produced: { byProduct: Object.fromEntries(PRODUCTS.map((p) => [p, 0])), totalKg: 0, bags: 0, bySize: {}, hours: 0 },
    wastageKg: 0,
    recoveryPct: 0,
    chokerPct: 0,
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
      case 'PRODUCTION_HOUR':
        s.produced.hours++;
        addBags(s.produced.bySize, parseBags(r.bags_by_size));
      // falls through: an hour counts like a day
      case 'PRODUCTION': {
        s.processed.bags += bags; s.processed.kg += kg;
        const by = byProductOf(r);
        for (const p of PRODUCTS) s.produced.byProduct[p] += by[p];
        break;
      }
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
  // Round once at the end so float noise does not show (0.1 + 0.2 etc).
  s.gatePasses.kg = round2(s.gatePasses.kg); s.gatePasses.amount = round2(s.gatePasses.amount);
  s.wheatIn.kg = round2(s.wheatIn.kg); s.wheatIn.amount = round2(s.wheatIn.amount);
  s.processed.kg = round2(s.processed.kg);
  for (const p of PRODUCTS) s.produced.byProduct[p] = round2(s.produced.byProduct[p]);
  s.produced.totalKg = round2(PRODUCTS.reduce((t, p) => t + s.produced.byProduct[p], 0));
  s.produced.bags = Object.values(bagTotals(s.produced.bySize).bags).reduce((a, b) => a + b, 0);
  s.chokerPct = chokerPct(s.produced.byProduct);
  s.emptyBagsSold.amount = round2(s.emptyBagsSold.amount);
  // A day's (or month's) recovery uses all its wheat and all its products: wheat is often entered once a shift.
  if (s.processed.kg > 0) {
    s.wastageKg = round2(s.processed.kg - s.produced.totalKg);
    s.recoveryPct = round2((s.produced.totalKg / s.processed.kg) * 100);
  }
  return s;
}

// One flat line of numbers from summarize(): what the "By day" table shows per date (D-043).
function flatSummary(s) {
  const out = {
    wheat_bags: s.wheatIn.bags, wheat_kg: s.wheatIn.kg, wheat_amount: s.wheatIn.amount,
    prod_bags: s.processed.bags, prod_kg: s.processed.kg, hours: s.produced.hours, packed_bags: s.produced.bags,
    products_kg: s.produced.totalKg, wastage_kg: s.wastageKg, recovery_pct: s.recoveryPct, choker_pct: s.chokerPct,
    bags_sold: s.emptyBagsSold.bags, bags_sold_amount: s.emptyBagsSold.amount, bags_discarded: s.emptyBagsDiscarded.bags,
    gp_passes: s.gatePasses.passes, gp_bags: s.gatePasses.bags, gp_kg: s.gatePasses.kg, gp_amount: s.gatePasses.amount,
  };
  PRODUCTS.forEach((p, i) => { out[PRODUCT_COLS[i]] = s.produced.byProduct[p]; });
  return out;
}

// Rows -> one summary line per date, newest first, plus the total of all of them (D-043): the hours of a
// day roll up into its line. Only TYPES count; old SOLD/PROCESSED/PRODUCED rows are in no day or total
// and come back in oldRows so the screen can still show and delete them. Each day has entries: its row count.
export function dailySummary(rows) {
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
