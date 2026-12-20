// The mill's products: the one list of their ids, labels and order (v3.1.0, D-058). Bag sizes are not here: the mill
// edits them in Settings and they are kept in the data folder (js/config.js, D-060).
//   label    what the screens show
//   col      the month CSV column holding the kg made (columns never move, so a rename changes only the label)
//   aliases  older names, still matched on old rows and gate pass items (any case)
//   choker   counts in the Choker % check (Choker Mota + Choker Fine, D-059)
//   retired  kept for old rows (shown where they have data), not offered for new entries
export const PRODUCT_LIST = [
  { label: 'Maida 1st', col: 'maida_kg', aliases: ['Maida', 'Maida IST'] },
  { label: 'Maida 2nd', col: 'maida2_kg' },
  { label: 'Suji Moti', col: 'suji_kg', aliases: ['Suji'] },
  { label: 'Suji Barik', col: 'suji2_kg', aliases: ['Suji 2nd'] },
  { label: 'Choker Mota', col: 'chokar_kg', aliases: ['Choker', 'Chokar'], choker: true },
  { label: 'Choker Fine', col: 'chokar_fine_kg', aliases: ['Chokar fine'], choker: true },
  { label: 'Mill Atta', col: 'atta_kg', aliases: ['Atta'] },
  { label: 'Chakki Atta', col: 'chakki_atta_kg' },
  { label: 'Dalia', col: 'dalia_kg', retired: true },
];

export const PRODUCTS = PRODUCT_LIST.map((p) => p.label);
export const PRODUCT_COLS = PRODUCT_LIST.map((p) => p.col);
export const ACTIVE = PRODUCT_LIST.filter((p) => !p.retired);
export const CHOKER = PRODUCT_LIST.filter((p) => p.choker).map((p) => p.label);
export const productByLabel = (label) => PRODUCT_LIST.find((p) => p.label === label);
// The short key a product goes by in the bags_by_size column, form field names and settings.json: its column without "_kg".
export const keyOf = (p) => p.col.replace(/_kg$/, '');
const byKey = new Map(PRODUCT_LIST.map((p) => [keyOf(p), p]));
export const productByKey = (key) => byKey.get(key) || null;

// The product a name is (a gate pass item, an old row), by its label or an older name, any case and spacing; else null.
const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
const byName = new Map(PRODUCT_LIST.flatMap((p) => [p.label, ...(p.aliases || [])].map((n) => [norm(n), p.label])));
export const productOf = (name) => byName.get(norm(name)) || null;
// A gate pass item as the screens show it: a product under its current name, other goods as typed.
export const itemName = (name) => productOf(name) || name;

// The products to show for some numbers: every current one, and a retired one only where it has data.
export const shownProducts = (hasData) => PRODUCT_LIST.filter((p) => !p.retired || hasData(p)).map((p) => p.label);

// Form field name of one bag-size count, e.g. "bags.atta.25"; bagFieldOf reads one back ({ p, size }) or null.
export const bagField = (p, size) => `bags.${keyOf(p)}.${Number(size)}`;
export function bagFieldOf(name) {
  const m = /^bags\.([a-z0-9_]+)\.(\d+(?:\.\d+)?)$/.exec(name);
  const p = m && byKey.get(m[1]);
  return p ? { p, size: Number(m[2]) } : null;
}

// ---------- bags by size: { 'Maida 1st': { 50: 40, 45: 3 }, 'Mill Atta': { 25: 20 } } ----------
// Saved in the bags_by_size column as "maida 50x40 45x3; atta 25x20" (product key, then size x bags, biggest size first).
// Keys, not labels, so a product can be renamed again without touching saved rows.
export function formatBags(map) {
  return PRODUCT_LIST.map((p) => {
    const sizes = map && map[p.label];
    const parts = sizes ? Object.entries(sizes).filter(([, n]) => Number(n)).sort(([a], [b]) => b - a).map(([s, n]) => `${s}x${n}`) : [];
    return parts.length ? `${keyOf(p)} ${parts.join(' ')}` : '';
  }).filter(Boolean).join('; ');
}

// Reads the column back. Parts it cannot read (a hand edit) are left out, never guessed.
export function parseBags(text) {
  const out = {};
  for (const part of String(text || '').split(';')) {
    const [key, ...pairs] = part.trim().split(/\s+/);
    const p = byKey.get(key);
    if (!p) continue;
    for (const pair of pairs) {
      const m = /^(\d+(?:\.\d+)?)x(-?\d+)$/.exec(pair);
      if (!m || !Number(m[2]) || !Number(m[1])) continue;
      const sizes = (out[p.label] = out[p.label] || {});
      const s = String(Number(m[1]));
      sizes[s] = (sizes[s] || 0) + Number(m[2]);
    }
  }
  return out;
}

// Add bags-by-size b into a (sign -1 takes off). Returns a.
export function addBags(a, b, sign = 1) {
  for (const [label, sizes] of Object.entries(b || {})) {
    const t = (a[label] = a[label] || {});
    for (const [s, n] of Object.entries(sizes)) t[s] = (t[s] || 0) + sign * n;
  }
  return a;
}

// Kg and bags of each product in a bags-by-size map: { kg: { 'Mill Atta': 500 }, bags: { 'Mill Atta': 20 } }.
export function bagTotals(map) {
  const kg = {}, bags = {};
  for (const [label, sizes] of Object.entries(map || {})) {
    for (const [s, n] of Object.entries(sizes)) { kg[label] = (kg[label] || 0) + Number(s) * n; bags[label] = (bags[label] || 0) + n; }
  }
  return { kg, bags };
}
