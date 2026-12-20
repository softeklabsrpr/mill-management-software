// Summary cards for a set of rows (today, or one month). Stock and bags in hand are running totals
// over all rows up to `upto`. All cards look the same (D-045); red only for a negative stock.
import Calc from './calc.js';
import * as Config from './config.js';
import { h, icon } from './ui.js';
import { fmt, kg, rs } from './format.js';

// Compact (v2.1.1): six small cards to a row on a laptop screen (label, number, one short line), and the two
// per-product cards side by side (`wide` = their width in twelfths) with the number on the label's line. Stock Tabler classes only.
function card(iconName, title, value, detail, testId, valueClass = '', wide = false) {
  const label = h('div', { class: 'subheader text-truncate', title }, icon(iconName, 'me-1'), title);
  const num = h('div', { class: ('h3 mb-0 text-nowrap ' + valueClass).trim() }, value);
  return h('div', { class: wide ? 'col-12 col-lg-' + wide : 'col-6 col-md-4 col-xl-2' },
    h('div', { class: 'card card-sm h-100', 'data-testid': testId }, h('div', { class: 'card-body py-2' },
      wide ? h('div', { class: 'd-flex align-items-baseline gap-2' }, label, h('div', { class: 'ms-auto' }, num)) : [label, num],
      h('div', { class: 'text-secondary small lh-sm' }, detail))));
}

export function summaryCards(rows, allRows, upto) {
  const s = Calc.summarize(rows);
  const stock = Calc.wheatStock(allRows, upto);
  const inHand = Calc.bagsInHand(allRows, upto);
  const share = Calc.productShares(s.produced.byProduct);
  const pstock = Calc.productStock(allRows, upto);
  // Dalia (retired in v3) shows only where it still has numbers.
  const made = Calc.shownProducts((p) => s.produced.byProduct[p.label] !== 0);
  const kept = Calc.shownProducts((p) => pstock[p.label] !== 0);
  // Choker % (Mota + Fine, D-059): red at or over the limit in Settings.
  const ckOver = Calc.chokerOver(s.chokerPct, Config.chokerLimit());
  const products = h('div', { class: 'd-flex flex-wrap gap-1 mt-1' }, made.map((p) =>
    h('span', { class: 'badge ' + (s.produced.byProduct[p] ? 'bg-primary-lt' : 'bg-secondary-lt') }, `${p} ${fmt(s.produced.byProduct[p])}` + (share[p] ? ` (${fmt(share[p])}%)` : ''))),
    s.produced.totalKg > 0 && h('span', { class: 'badge ' + (ckOver ? 'bg-danger text-danger-fg' : 'bg-secondary-lt'), 'data-testid': 'card-choker', title: `Choker Mota + Choker Fine; limit ${fmt(Config.chokerLimit())}%` }, `Choker ${fmt(s.chokerPct)}%`));
  const stockBadges = h('div', { class: 'd-flex flex-wrap gap-1 mt-1' }, kept.map((p) =>
    h('span', { class: 'badge ' + (pstock[p] < 0 ? 'bg-danger-lt' : pstock[p] ? 'bg-primary-lt' : 'bg-secondary-lt') }, `${p} ${fmt(pstock[p])}`)));
  const stockTotal = Calc.round2(Calc.PRODUCTS.reduce((t, p) => t + pstock[p], 0));
  const hours = s.produced.hours;
  return h('div', { class: 'row g-2' },
    card('shopping-cart', 'Wheat bought', `${fmt(s.wheatIn.bags)} bags`, [kg(s.wheatIn.kg), ' · ', h('b', {}, rs(s.wheatIn.amount))], 'card-wheat-bought'),
    card('building-factory-2', 'Wheat used', kg(s.processed.kg), `${fmt(s.processed.bags)} bags · ${fmt(hours)} ${hours === 1 ? 'hour' : 'hours'} entered`, 'card-processed'),
    card('percentage', 'Recovery', s.recoveryPct ? fmt(s.recoveryPct) + '%' : '–', s.processed.kg ? `Wastage ${kg(s.wastageKg)}` : 'No wheat entered', 'card-wastage'),
    card('building-warehouse', 'Wheat stock', `${fmt(stock.bags)} bags`, `${kg(stock.kg)} in hand`, 'card-stock',
      stock.kg < 0 || stock.bags < 0 ? 'text-danger' : ''),
    card('paper-bag', 'Empty bags', `${fmt(inHand)} in hand`, `Sold ${fmt(s.emptyBagsSold.bags)} (${rs(s.emptyBagsSold.amount)}) · discarded ${fmt(s.emptyBagsDiscarded.bags)}`, 'card-bags'),
    card('truck-delivery', 'Gate passes', `${fmt(s.gatePasses.passes)} ${s.gatePasses.passes === 1 ? 'pass' : 'passes'}`,
      [`${fmt(s.gatePasses.bags)} bags · ${kg(s.gatePasses.kg)} · `, h('b', {}, rs(s.gatePasses.amount))], 'card-gate-passes'),
    card('package', 'Products made', `${kg(s.produced.totalKg)} · ${fmt(s.produced.bags)} bags`, products, 'card-products', '', 7),
    card('packages', 'Product stock in hand', kg(stockTotal), stockBadges, 'card-product-stock', stockTotal < 0 ? 'text-danger' : '', 5));
}
