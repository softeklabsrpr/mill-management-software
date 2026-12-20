// The mill's own settings, kept in the data folder as settings.json so they travel with the data (v3.1.0, D-060):
// each product's bag sizes, the Choker % limit, and the printed gate pass (mill name, print rates).
// Everything reads the bag sizes through here. Pure JS: the store reads and writes the file, the app calls use().
//
// settings.json: { "bag_sizes": { "maida": [50, 25], ... }, "choker_limit_pct": 30, "mill_name": "", "print_rates": true }
// (product keys as in bags_by_size, sizes in kg in the order the forms show them).
import { ACTIVE, keyOf, productByLabel, parseBags } from './products.js';

export const SETTINGS_FILE = 'settings.json';
export const DEFAULT_SIZES = [50, 25];
export const DEFAULT_LIMIT = 30;
export const MAX_SIZE = 1000;

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const goodSize = (n) => Number.isFinite(n) && n > 0 && n <= MAX_SIZE;

/**
 * The settings of a folder that has no settings.json yet (nothing is written until one is changed, D-063).
 * Bag sizes: the sizes this folder's saved rows already use, most bags first (a v3.0 folder keeps its sizes), else
 * 50 and 25 kg. legacy: the printed gate pass settings this browser kept before v3.1 ({ mill_name, print_rates }).
 */
export function defaults(rows = [], legacy = {}) {
  const used = {};
  for (const r of rows) {
    for (const [label, sizes] of Object.entries(parseBags(r.bags_by_size))) {
      const k = keyOf(productByLabel(label));
      for (const [s, n] of Object.entries(sizes)) if (n > 0) (used[k] = used[k] || {})[s] = (used[k][s] || 0) + n;
    }
  }
  const bag_sizes = Object.fromEntries(ACTIVE.map((p) => {
    const u = Object.entries(used[keyOf(p)] || {}).sort(([a, x], [b, y]) => y - x || b - a).map(([s]) => Number(s));
    return [keyOf(p), u.length ? u : [...DEFAULT_SIZES]];
  }));
  return normalize({ bag_sizes, choker_limit_pct: DEFAULT_LIMIT, ...legacy });
}

// Settings as saved: every current product with a list of sizes (kg, > 0, no repeats), a limit of 1-100 %, a name, a flag.
// Anything it cannot use is replaced by the default, never guessed.
export function normalize(obj) {
  const o = obj && typeof obj === 'object' ? obj : {};
  const given = o.bag_sizes && typeof o.bag_sizes === 'object' ? o.bag_sizes : {};
  const bag_sizes = Object.fromEntries(ACTIVE.map((p) => {
    const list = Array.isArray(given[keyOf(p)]) ? given[keyOf(p)] : [...DEFAULT_SIZES];
    return [keyOf(p), [...new Set(list.map((s) => round2(Number(s))).filter(goodSize))]];
  }));
  const limit = Number(o.choker_limit_pct);
  return {
    bag_sizes,
    choker_limit_pct: Number.isFinite(limit) && limit > 0 && limit <= 100 ? round2(limit) : DEFAULT_LIMIT,
    mill_name: typeof o.mill_name === 'string' ? o.mill_name.trim().slice(0, 120) : '',
    print_rates: o.print_rates !== false,
  };
}

export const toText = (s) => JSON.stringify(normalize(s), null, 2) + '\n';
// The text of settings.json -> settings. Throws on a file that is not JSON (the caller says so and uses the defaults).
export const parseSettings = (text) => normalize(JSON.parse(String(text).replace(/^\uFEFF/, '')));

// ---------- the settings in use (the open folder's) ----------
let current = defaults();
export const use = (s) => { current = normalize(s); return current; };
export const settings = () => current;
export const sizesOf = (p) => current.bag_sizes[keyOf(p)] || [];
export const chokerLimit = () => current.choker_limit_pct;

// The sizes to show for a product: its current sizes (Settings) in order, then any other size that has bags in the
// maps given (a saved row's own sizes, sizes still in stock), biggest first. So a size removed from Settings still
// shows, and can still be edited, wherever it has bags (D-061).
export function sizesFor(label, ...maps) {
  const own = sizesOf(productByLabel(label));
  const extra = new Set();
  for (const m of maps) for (const [s, n] of Object.entries((m && m[label]) || {})) if (n && !own.includes(Number(s))) extra.add(Number(s));
  return [...own, ...[...extra].sort((a, b) => b - a)];
}

// ---------- changes from the Settings page ----------
// A bag size typed in Settings: its error, or null.
export function sizeError(p, value, s = current) {
  const v = String(value ?? '').trim();
  if (!v) return 'Type the bag size in kg.';
  const n = Number(v);
  if (!goodSize(n)) return `A bag size must be more than 0 and at most ${MAX_SIZE} kg.`;
  if (round2(n) !== n) return 'Use at most 2 decimals.';
  if ((s.bag_sizes[keyOf(p)] || []).includes(n)) return `${p.label} already has ${n} kg bags.`;
  return null;
}
export const withSize = (s, p, size) => normalize({ ...s, bag_sizes: { ...s.bag_sizes, [keyOf(p)]: [...s.bag_sizes[keyOf(p)], Number(size)] } });
export const withoutSize = (s, p, size) => normalize({ ...s, bag_sizes: { ...s.bag_sizes, [keyOf(p)]: s.bag_sizes[keyOf(p)].filter((x) => x !== Number(size)) } });

// What differs between two settings, for the change log and the confirm box: [{ label, before, after }].
export function settingsChanges(a, b) {
  const x = normalize(a), y = normalize(b), out = [];
  const list = (l) => (l.length ? l.map((n) => n + ' kg').join(', ') : 'none');
  for (const p of ACTIVE) {
    const k = keyOf(p);
    if (x.bag_sizes[k].join() !== y.bag_sizes[k].join()) out.push({ label: `${p.label} bag sizes`, before: list(x.bag_sizes[k]), after: list(y.bag_sizes[k]) });
  }
  if (x.choker_limit_pct !== y.choker_limit_pct) out.push({ label: 'Choker % limit', before: x.choker_limit_pct + '%', after: y.choker_limit_pct + '%' });
  if (x.mill_name !== y.mill_name) out.push({ label: 'Mill name', before: x.mill_name, after: y.mill_name });
  if (x.print_rates !== y.print_rates) out.push({ label: 'Print rates', before: x.print_rates ? 'Yes' : 'No', after: y.print_rates ? 'Yes' : 'No' });
  return out;
}
