// The mill's products and their bag sizes: the one place to change them (v3.0.0, D-053).
// Order and sizes are the hourly production sheet's (Mill-Hourly-v3): each product is packed in bags of
// several sizes, listed in the order the shift fills them in.
//   label    what the screens show (v3 names: Maida IST, Choker, Choker Fine)
//   col      the month CSV column holding the kg made (columns never move, so a rename changes only the label)
//   sizes    kg per bag, in the order the form shows them
//   aliases  older names, still matched on old rows and gate pass items (any case)
//   retired  kept for old rows (shown where they have data), not offered for new entries
export const PRODUCT_LIST = [
  { label: 'Maida IST', col: 'maida_kg', sizes: [50, 44, 47, 30, 25, 45, 49, 40, 56, 33], aliases: ['Maida', 'Maida 1st'] },
  { label: 'Maida 2nd', col: 'maida2_kg', sizes: [50, 25, 10, 45] },
  { label: 'Suji', col: 'suji_kg', sizes: [50, 30, 44, 49, 25] },
  { label: 'Suji 2nd', col: 'suji2_kg', sizes: [50, 25, 10] },
  { label: 'Choker', col: 'chokar_kg', sizes: [45, 25, 30, 47, 48], aliases: ['Chokar'] },
  { label: 'Choker Fine', col: 'chokar_fine_kg', sizes: [48, 47, 30], aliases: ['Chokar fine'] },
  { label: 'Atta', col: 'atta_kg', sizes: [50, 25, 10, 5] },
  { label: 'Dalia', col: 'dalia_kg', sizes: [], retired: true },
];

export const PRODUCTS = PRODUCT_LIST.map((p) => p.label);
export const PRODUCT_COLS = PRODUCT_LIST.map((p) => p.col);
export const ACTIVE = PRODUCT_LIST.filter((p) => !p.retired);
export const productByLabel = (label) => PRODUCT_LIST.find((p) => p.label === label);
// The short key a product goes by in the bags_by_size column and in form field names: its column without "_kg".
export const keyOf = (p) => p.col.replace(/_kg$/, '');
const byKey = new Map(PRODUCT_LIST.map((p) => [keyOf(p), p]));

// The product a name is (a gate pass item, an old row), by its label or an older name, any case and spacing; else null.
const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
const byName = new Map(PRODUCT_LIST.flatMap((p) => [p.label, ...(p.aliases || [])].map((n) => [norm(n), p.label])));
export const productOf = (name) => byName.get(norm(name)) || null;

// The products to show for some numbers: every current one, and a retired one only where it has data.
export const shownProducts = (hasData) => PRODUCT_LIST.filter((p) => !p.retired || hasData(p)).map((p) => p.label);

// Form field name of one bag-size count, e.g. "bags.atta.25".
export const bagField = (p, size) => `bags.${keyOf(p)}.${size}`;

// ---------- bags by size: { 'Maida IST': { 50: 40, 45: 3 }, Atta: { 25: 20 } } ----------
// Saved in the bags_by_size column as "maida 50x40 45x3; atta 25x20" (product key, then size x bags).
// Keys, not labels, so a product can be renamed again without touching saved rows.
export function formatBags(map) {
  return PRODUCT_LIST.map((p) => {
    const sizes = map && map[p.label];
    const parts = sizes ? Object.entries(sizes).filter(([, n]) => Number(n)).sort(([a], [b]) => order(p, a) - order(p, b)).map(([s, n]) => `${s}x${n}`) : [];
    return parts.length ? `${keyOf(p)} ${parts.join(' ')}` : '';
  }).filter(Boolean).join('; ');
}
const order = (p, size) => { const i = p.sizes.indexOf(Number(size)); return i < 0 ? 1000 + Number(size) : i; };

// Reads the column back. Parts it cannot read (a hand edit) are left out, never guessed.
export function parseBags(text) {
  const out = {};
  for (const part of String(text || '').split(';')) {
    const [key, ...pairs] = part.trim().split(/\s+/);
    const p = byKey.get(key);
    if (!p) continue;
    for (const pair of pairs) {
      const m = /^(\d+(?:\.\d+)?)x(-?\d+)$/.exec(pair);
      if (!m || !Number(m[2])) continue;
      const sizes = (out[p.label] = out[p.label] || {});
      sizes[m[1]] = (sizes[m[1]] || 0) + Number(m[2]);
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

// Kg and bags of each product in a bags-by-size map: { kg: { Atta: 500 }, bags: { Atta: 20 } }.
export function bagTotals(map) {
  const kg = {}, bags = {};
  for (const [label, sizes] of Object.entries(map || {})) {
    for (const [s, n] of Object.entries(sizes)) { kg[label] = (kg[label] || 0) + Number(s) * n; bags[label] = (bags[label] || 0) + n; }
  }
  return { kg, bags };
}

// The sizes to show for a product: its own sizes in order, then any other size that has bags.
export function sizesFor(label, ...maps) {
  const p = productByLabel(label);
  const extra = new Set();
  for (const m of maps) for (const [s, n] of Object.entries((m && m[label]) || {})) if (n && !p.sizes.includes(Number(s))) extra.add(Number(s));
  return [...p.sizes, ...[...extra].sort((a, b) => b - a)];
}
