// The saved row: its CSV columns, its types, and the small number / date helpers every rule uses. Pure JS.
import { PRODUCT_COLS } from './products.js';

// Gate pass columns (D-051): one CSV row per item line; the pass's own fields repeat on each line.
export const PASS_COLS = ['pass_no', 'vehicle', 'driver', 'order_no', 'invoice_no', 'broker', 'filling_kg', 'rate_per_bag', 'kanta_kg'];

// CSV columns, in file order. New columns only ever go at the end, so existing positions never move:
// v0.2.0's, then updated_at (D-041), then v2.1.0's (D-050, D-051), then v3.0.0's (D-054): the hour of a
// production entry, Suji Barik (was Suji 2nd), and the bags packed by size; then v3.1.0's Chakki Atta (D-058).
export const COLUMNS = ['id', 'date', 'type', 'product', 'bags', 'weight_kg', 'rate_per_kg', 'amount', 'party', 'note', 'created_at',
  'atta_kg', 'maida_kg', 'suji_kg', 'dalia_kg', 'chokar_kg', 'updated_at', 'maida2_kg', 'chokar_fine_kg', ...PASS_COLS,
  'hour', 'suji2_kg', 'bags_by_size', 'chakki_atta_kg'];
if (PRODUCT_COLS.some((c) => !COLUMNS.includes(c))) throw new Error('Every product needs its kg column in COLUMNS.');

// Entry types that count in the sums. `entered: false`: still read and counted, but no longer entered
// (v2's one-per-day PRODUCTION is now entered by the hour, D-055).
export const TYPES = {
  WHEAT_IN: { label: 'Wheat bought' },
  PRODUCTION_HOUR: { label: 'Production' },
  PRODUCTION: { label: 'Production (whole day, before v3)', entered: false },
  EMPTY_BAGS_SOLD: { label: 'Empty bags sold' },
  EMPTY_BAGS_DISCARDED: { label: 'Empty bags discarded' },
  STOCK_ADJUST: { label: 'Product stock correction' },
  GATE_PASS: { label: 'Gate pass' },
};
export const PRODUCTION_TYPES = ['PRODUCTION_HOUR', 'PRODUCTION'];

// Types that may still be in a CSV but are in no sum: shown under "old entries" only.
// SOLD is hidden for now (D-034); PROCESSED/PRODUCED were replaced by PRODUCTION (D-033).
export const OLD_TYPES = {
  SOLD: { label: 'Product sold (hidden)' },
  PROCESSED: { label: 'Wheat processed (old)' },
  PRODUCED: { label: 'Product made (old)' },
};

export const typeLabel = (t) => (TYPES[t] || OLD_TYPES[t] || { label: t }).label;

export function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const blank = (v) => v === undefined || v === null || String(v).trim() === '';
export const text = (v) => (blank(v) ? '' : String(v).trim());

export function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export const monthOf = (date) => String(date).slice(0, 7);
export function lastDayOfMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
export function prevMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
// Local calendar date as YYYY-MM-DD.
export function localDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Hours of a production day: 0 -> "00:00", the saved value; hourLabel(6) -> "06:00 – 07:00", what the screens show.
export const hourValue = (i) => String(i).padStart(2, '0') + ':00';
export const hourLabel = (v) => {
  const i = hourIndex(v);
  return i == null ? '' : `${hourValue(i)} – ${hourValue((i + 1) % 24)}`;
};
// "06:00" or "6" -> 6; anything else -> null.
export function hourIndex(v) {
  const m = /^(\d{1,2})(?::00)?$/.exec(String(v ?? '').trim());
  const i = m ? Number(m[1]) : NaN;
  return Number.isInteger(i) && i >= 0 && i < 24 ? i : null;
}

// Newest first: by date, then by hour, then by when it was entered.
export const sortNewestFirst = (rows) => rows.slice().sort((a, b) => (b.date + (b.hour || '') + b.created_at).localeCompare(a.date + (a.hour || '') + a.created_at));

export function emptyRow(input) {
  const row = Object.fromEntries(COLUMNS.map((c) => [c, '']));
  row.date = input.date;
  row.type = input.type;
  row.note = text(input.note);
  return row;
}

// Field checks. Each returns an error message or null.
export function wholeAboveZero(v, label) {
  if (blank(v)) return label + ' is required.';
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return label + ' must be more than 0.';
  if (!Number.isInteger(n)) return label + ' must be a whole number.';
  return null;
}
export function aboveZero(v, label) {
  if (blank(v)) return label + ' is required.';
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return label + ' must be more than 0.';
  return null;
}
export function zeroOrMore(v, label) {
  if (blank(v)) return null; // blank means 0
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return label + ' must be 0 or more.';
  return null;
}
// Blank, or a whole number; negative too when minus is allowed (a stock correction).
export function wholeOrBlank(v, label, minus = false) {
  if (blank(v)) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || !Number.isInteger(n)) return label + ' must be a whole number.';
  if (!minus && n < 0) return label + ' must be 0 or more.';
  if (Math.abs(n) > 999999) return label + ' is too large.';
  return null;
}
