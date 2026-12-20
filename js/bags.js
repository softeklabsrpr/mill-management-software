// Bags by size on screen: the bag-count grid of the Production and Correct-the-stock forms, and the read-only
// tables of bags by size (product stock, a day's packing). Stock Tabler classes only.
import Calc from './calc.js';
import { h } from './ui.js';
import { fmt, kg } from './format.js';

/**
 * The grid of bag counts: one line per product, one small box per bag size (in the product's own order).
 * add(name, opts) is the entry form's field maker; the boxes are its fields, so checks and Edit work as for any field.
 * Returns { el, render(values) } that fills each line's bags and kg.
 */
export function bagGrid(add, { minus = false } = {}) {
  const lines = Calc.ACTIVE.map((p) => {
    const boxes = p.sizes.map((s) => add(Calc.bagField(p, s), { label: `${s} kg`, aria: `${p.label} ${s} kg bags`, bare: true, placeholder: minus ? '±' : '–' }));
    const bags = h('td', { class: 'text-end text-nowrap', 'data-testid': 'line-bags' }), out = h('td', { class: 'text-end text-nowrap fw-bold', 'data-testid': 'line-kg' });
    return { p, bags, out, tr: h('tr', { 'data-product': p.label }, h('td', { class: 'fw-bold text-nowrap' }, p.label), h('td', {}, h('div', { class: 'row g-2' }, boxes)), bags, out) };
  });
  const el = h('div', { class: 'table-responsive mb-3' }, h('table', { class: 'table table-sm table-vcenter mb-0', 'data-testid': 'bag-grid' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Product'), h('th', {}, 'Bag size × number of bags'), h('th', { class: 'text-end' }, 'Bags'), h('th', { class: 'text-end' }, 'Output (kg)'))),
    h('tbody', {}, lines.map((l) => l.tr))));
  return {
    el,
    render(values) {
      const { kg: kgs, bags } = Calc.bagTotals(Calc.bagsFromInput(values, () => {}, minus));
      for (const l of lines) { l.bags.textContent = fmt(bags[l.p.label] || 0); l.out.textContent = fmt(Calc.round2(kgs[l.p.label] || 0)); }
    },
  };
}

// Badges "50 kg × 12" for one product's bags by size; a minus shows red.
export const sizeBadges = (label, sizes, ...more) => Calc.sizesFor(label, { [label]: sizes }, ...more)
  .filter((s) => sizes && sizes[s])
  .map((s) => h('span', { class: 'badge me-1 mb-1 ' + (sizes[s] < 0 ? 'bg-danger-lt' : 'bg-secondary-lt'), 'data-size': s }, `${s} kg × ${fmt(sizes[s])}`));

/**
 * A table of products with their kg and bags by size. kgBy: { Atta: kg }; bySize: { Atta: { 25: 20 } }.
 * products: the labels to list. testId names the table for the tests.
 */
export function bagTable(products, kgBy, bySize, testId, kgTitle = 'Kg') {
  return h('div', { class: 'table-responsive' }, h('table', { class: 'table table-sm table-vcenter card-table mb-0', 'data-testid': testId },
    h('thead', {}, h('tr', {}, h('th', {}, 'Product'), h('th', { class: 'text-end' }, kgTitle), h('th', {}, 'Bags by size'))),
    h('tbody', {}, products.map((p) => h('tr', { 'data-product': p },
      h('td', { class: 'fw-bold text-nowrap' }, p),
      h('td', { class: 'text-end text-nowrap' + (kgBy[p] < 0 ? ' text-danger' : kgBy[p] ? '' : ' text-secondary') }, kgBy[p] ? kg(kgBy[p]) : '–'),
      h('td', {}, sizeBadges(p, bySize[p] || {}).length ? sizeBadges(p, bySize[p] || {}) : h('span', { class: 'text-secondary' }, '–')))))));
}
