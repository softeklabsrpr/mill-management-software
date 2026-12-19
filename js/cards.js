// Summary cards for a set of rows (today, or one month). Stock and bags in hand are running totals
// over all rows up to `upto`. All six cards look the same (D-045); red only for a negative stock.
import Calc from './calc.js';
import { h, icon } from './ui.js';
import { fmt, kg, rs } from './format.js';

function card(iconName, title, value, detail, testId, valueClass = '') {
  return h('div', { class: 'col-sm-6 col-lg-4 col-xl-3' },
    h('div', { class: 'card card-sm h-100', 'data-testid': testId }, h('div', { class: 'card-body' },
      h('div', { class: 'd-flex align-items-center mb-2' },
        h('div', { class: 'subheader' }, title),
        h('span', { class: 'avatar avatar-sm bg-primary-lt ms-auto' }, icon(iconName))),
      h('div', { class: ('h2 mb-1 ' + valueClass).trim() }, value),
      h('div', { class: 'text-secondary small' }, detail))));
}

export function summaryCards(rows, allRows, upto) {
  const s = Calc.summarize(rows);
  const stock = Calc.wheatStock(allRows, upto);
  const inHand = Calc.bagsInHand(allRows, upto);
  const share = Calc.productShares(Object.fromEntries(Calc.PRODUCTS.map((p, i) => [Calc.PRODUCT_COLS[i], s.produced.byProduct[p]])));
  const products = h('div', { class: 'd-flex flex-wrap gap-1' }, Calc.PRODUCTS.map((p) =>
    h('span', { class: 'badge ' + (s.produced.byProduct[p] ? 'bg-primary-lt' : 'bg-secondary-lt') }, `${p} ${fmt(s.produced.byProduct[p])}` + (share[p] ? ` (${fmt(share[p])}%)` : ''))));
  const pstock = Calc.productStock(allRows, upto);
  const stockBadges = h('div', { class: 'd-flex flex-wrap gap-1' }, Calc.PRODUCTS.map((p) =>
    h('span', { class: 'badge ' + (pstock[p] < 0 ? 'bg-danger-lt' : pstock[p] ? 'bg-primary-lt' : 'bg-secondary-lt') }, `${p} ${fmt(pstock[p])}`)));
  const stockTotal = Calc.round2(Calc.PRODUCTS.reduce((t, p) => t + pstock[p], 0));
  return h('div', { class: 'row row-cards' },
    card('shopping-cart', 'Wheat bought', `${fmt(s.wheatIn.bags)} bags`, [kg(s.wheatIn.kg), ' · ', h('b', {}, rs(s.wheatIn.amount))], 'card-wheat-bought'),
    card('building-factory-2', 'Wheat processed', `${fmt(s.processed.bags)} bags`, kg(s.processed.kg), 'card-processed'),
    card('package', 'Products made', kg(s.produced.totalKg), products, 'card-products'),
    card('trash', 'Wastage', kg(s.wastageKg), `Yield ${fmt(s.yieldPct)}% (processed − products)`, 'card-wastage'),
    card('paper-bag', 'Empty bags in hand', fmt(inHand), `Sold ${fmt(s.emptyBagsSold.bags)} (${rs(s.emptyBagsSold.amount)}) · discarded ${fmt(s.emptyBagsDiscarded.bags)}`, 'card-bags'),
    card('building-warehouse', 'Wheat stock in hand', `${fmt(stock.bags)} bags`, `${kg(stock.kg)} (all bought − all processed)`, 'card-stock',
      stock.kg < 0 || stock.bags < 0 ? 'text-danger' : ''),
    card('truck-delivery', 'Sent out (gate passes)', `${fmt(s.gatePasses.passes)} ${s.gatePasses.passes === 1 ? 'pass' : 'passes'}`,
      [`${fmt(s.gatePasses.bags)} bags · ${kg(s.gatePasses.kg)} · `, h('b', {}, rs(s.gatePasses.amount))], 'card-gate-passes'),
    card('packages', 'Product stock in hand', kg(stockTotal), stockBadges, 'card-product-stock', stockTotal < 0 ? 'text-danger' : ''));
}
