// The entries table (AG Grid Community, default Quartz theme), on Entries (this + last month) and History (one month).
// D-043: an "Entry type" switch picks the view: By day (one row per date, grouped columns, a total row; a day opens
// in the drawer with its entries and Edit / Delete) or one view per type with only that type's columns.
// D-044: no column filters; click a column name to sort. The only filters are the dates and the Entry type switch.
// Old SOLD/PROCESSED/PRODUCED rows are in no view and no sum; a note above the table opens them.
import Calc from './calc.js';
import * as Config from './config.js';
import { $, h, icon } from './ui.js';
import { dayLabel, fmt, rs } from './format.js';
import { segmented } from './forms.js';
import { bagTable } from './bags.js';

const VIEWS = [
  { value: 'day', label: 'By day', icon: 'calendar' },
  { value: 'WHEAT_IN', label: 'Wheat bought', icon: 'shopping-cart' },
  { value: 'PRODUCTION', label: 'Production', icon: 'building-factory-2' },
  { value: 'BAGS', label: 'Empty bags', icon: 'paper-bag' },
  { value: 'GATE_PASS', label: 'Gate passes', icon: 'truck-delivery' },
];
const BAG_TYPES = ['EMPTY_BAGS_SOLD', 'EMPTY_BAGS_DISCARDED'];
const inView = (view, r) => (view === 'BAGS' ? BAG_TYPES.includes(r.type) : view === 'PRODUCTION' ? Calc.PRODUCTION_TYPES.includes(r.type) : r.type === view);

// Every number cell, in every view and the drawer: 0 or nothing shows as a light dash.
const DASH = '–';
const isZero = (v) => v == null || v === '' || Number(v) === 0 || !Number.isFinite(Number(v));
function show(kind, v) {
  if (isZero(v)) return DASH;
  if (kind === 'rs') return rs(v);
  if (kind === 'pct') return fmt(v) + '%';
  return fmt(v);
}
const n = (v) => (v === '' || v == null ? null : Number(v));

// Production %s (D-059): a product's kg with its share of the packed total beside it, and the Choker % (Mota + Fine)
// in red at or over the limit in Settings; such a line is red too, so a bad hour or day shows at a glance.
const pctOf = (part, total) => (Number(total) > 0 && Number(part) ? Calc.round2((Number(part) / Number(total)) * 100) : 0);
const over = (pct) => Calc.chokerOver(pct, Config.chokerLimit());
function kgPct(v, pct) {
  if (isZero(v)) return DASH;
  return h('span', {}, fmt(v), pct ? [' ', h('span', { class: 'text-secondary small', 'data-pct': '' }, fmt(pct) + '%')] : null);
}
// A badge in an AG Grid cell, centred in the row's height.
const inCell = (el) => h('div', { class: 'd-flex align-items-center justify-content-end h-100' }, el);
function chokerBadge(pct) {
  if (isZero(pct)) return DASH;
  return h('span', { class: 'badge ' + (over(pct) ? 'bg-danger text-danger-fg' : 'bg-secondary-lt'), 'data-testid': 'choker-pct', title: `Choker Mota + Choker Fine; limit ${fmt(Config.chokerLimit())}%` }, fmt(pct) + '%');
}

// Date filter: from only = that one day; from and to = the range.
function inRange(date, from, to) {
  if (!from) return true;
  return to ? date >= from && date <= to : date === from;
}

function actionBadge(row) {
  if (row.isTotal) return h('span', { class: 'fw-bold' }, `Sold ${fmt(row.sold)} · Discarded ${fmt(row.discarded)}`);
  const sold = row.type === 'EMPTY_BAGS_SOLD';
  return h('span', { class: 'badge ' + (sold ? 'bg-primary-lt' : 'bg-secondary-lt') }, sold ? 'Sold' : 'Discarded');
}

// Columns of one entry type: used by its table view and by its section in the day drawer.
// kind: 'n' (count), 'kg', 'rs' (₹), 'pct' -> right-aligned numbers; 'text'; 'action' (badge).
// products: the product labels to show (every current one, and Dalia only where there is old Dalia data).
// withPct: each product's kg shows its % of the line's packed total.
const totals = (r) => (r.isTotal ? r.t : Calc.productionTotals(r));
const productFields = (products, withPct) => products.map((p) => {
  const get = (r) => n(r[Calc.productByLabel(p).col]);
  return { label: p + ' kg', kind: 'kg', get, ...(withPct ? { pct: (r) => pctOf(get(r), totals(r).productsKg) } : {}) };
});
const entryCols = (products) => ({
  WHEAT_IN: [
    { label: 'Bags', kind: 'n', get: (r) => n(r.bags) },
    { label: 'Kg', kind: 'kg', get: (r) => n(r.weight_kg) },
    { label: 'Rate ₹/kg', kind: 'rs', get: (r) => n(r.rate_per_kg) },
    { label: 'Amount ₹', kind: 'rs', get: (r) => n(r.amount) },
    { label: 'Supplier', kind: 'text', get: (r) => r.party },
    { label: 'Note', kind: 'text', get: (r) => r.note, flex: true },
  ],
  // One line per hour (D-054); a v2 whole-day entry shows "Whole day".
  PRODUCTION: [
    { label: 'Hour', kind: 'text', get: (r) => (r.isTotal ? '' : r.type === 'PRODUCTION' ? 'Whole day' : Calc.hourLabel(r.hour)), width: 140 },
    { label: 'Wheat bags', kind: 'n', get: (r) => n(r.bags) },
    { label: 'Wheat kg', kind: 'kg', get: (r) => n(r.weight_kg) },
    ...productFields(products, true),
    { label: 'Total kg', kind: 'kg', get: (r) => totals(r).productsKg },
    { label: 'Choker %', kind: 'choker', get: (r) => totals(r).chokerPct },
    { label: 'Bags packed', kind: 'n', get: (r) => totals(r).bags },
    { label: 'Recovery %', kind: 'pct', get: (r) => totals(r).recoveryPct },
    { label: 'Note', kind: 'text', get: (r) => r.note, flex: true },
  ],
  BAGS: [
    { label: 'Action', kind: 'action', get: (r) => (r.isTotal ? 'Total' : r.type === 'EMPTY_BAGS_SOLD' ? 'Sold' : 'Discarded') },
    { label: 'Bags', kind: 'n', get: (r) => n(r.bags) },
    { label: 'Rate ₹/bag', kind: 'rs', get: (r) => (r.type === 'EMPTY_BAGS_SOLD' && n(r.bags) ? Calc.round2(Number(r.amount) / Number(r.bags)) : null) },
    { label: 'Amount ₹', kind: 'rs', get: (r) => n(r.amount) },
    { label: 'Buyer', kind: 'text', get: (r) => r.party },
    { label: 'Reason / note', kind: 'text', get: (r) => r.note, flex: true },
  ],
  // One line per item; the pass's own fields repeat on each of its lines, as on the mill's register.
  GATE_PASS: [
    { label: 'Pass no.', kind: 'text', get: (r) => r.pass_no, width: 100 },
    { label: 'Party', kind: 'text', get: (r) => r.party },
    { label: 'Item', kind: 'text', get: (r) => Calc.itemName(r.product) },
    { label: 'Bags', kind: 'n', get: (r) => n(r.bags) },
    { label: 'Filling kg', kind: 'kg', get: (r) => n(r.filling_kg) },
    { label: 'Kg', kind: 'kg', get: (r) => n(r.weight_kg) },
    { label: 'Rate ₹/bag', kind: 'rs', get: (r) => n(r.rate_per_bag) },
    { label: 'Amount ₹', kind: 'rs', get: (r) => n(r.amount) },
    { label: 'Vehicle', kind: 'text', get: (r) => r.vehicle },
    { label: 'Note', kind: 'text', get: (r) => r.note, flex: true },
  ],
  STOCK_ADJUST: [
    { label: 'Bags', kind: 'text', get: (r) => Calc.describeFields({ bags_by_size: r.bags_by_size }) || 'kg only (before v3)' },
    ...productFields(products),
    { label: 'Note', kind: 'text', get: (r) => r.note, flex: true },
  ],
});
// Old rows (drawer only): what they hold, so they can be checked before deleting.
const OLD_COLS = [
  { label: 'Date', kind: 'text', get: (r) => r.date },
  { label: 'Type', kind: 'text', get: (r) => Calc.typeLabel(r.type) + (r.product ? ': ' + r.product : '') },
  { label: 'Bags', kind: 'n', get: (r) => n(r.bags) },
  { label: 'Kg', kind: 'kg', get: (r) => n(r.weight_kg) },
  { label: 'Amount ₹', kind: 'rs', get: (r) => n(r.amount) },
  { label: 'Note', kind: 'text', get: (r) => r.note },
];

// Total line of a type view, shaped like an entry so the same columns read it.
function totalOf(view, rows) {
  const s = Calc.summarize(rows);
  if (view === 'WHEAT_IN') {
    return { isTotal: true, date: 'Total', type: view, bags: s.wheatIn.bags, weight_kg: s.wheatIn.kg, amount: s.wheatIn.amount,
      rate_per_kg: s.wheatIn.kg ? Calc.round2(s.wheatIn.amount / s.wheatIn.kg) : null };
  }
  if (view === 'PRODUCTION') {
    const t = { isTotal: true, date: 'Total', type: view, bags: s.processed.bags, weight_kg: s.processed.kg,
      t: { productsKg: s.produced.totalKg, bags: s.produced.bags, recoveryPct: s.recoveryPct, chokerPct: s.chokerPct } };
    Calc.PRODUCTS.forEach((p, i) => { t[Calc.PRODUCT_COLS[i]] = s.produced.byProduct[p]; });
    return t;
  }
  if (view === 'GATE_PASS') return { isTotal: true, date: 'Total', type: view, bags: s.gatePasses.bags, weight_kg: s.gatePasses.kg, amount: s.gatePasses.amount };
  return { isTotal: true, date: 'Total', type: 'TOTAL', sold: s.emptyBagsSold.bags, discarded: s.emptyBagsDiscarded.bags,
    bags: s.emptyBagsSold.bags + s.emptyBagsDiscarded.bags, amount: s.emptyBagsSold.amount };
}

// AG Grid column from a column spec. Same widths in every view.
function numCol(headerName, valueGetter, kind, extra) {
  return {
    headerName, valueGetter, width: kind === 'rs' ? 130 : 112, minWidth: 90,
    headerClass: 'ag-right-aligned-header',
    valueFormatter: (p) => show(kind, p.value),
    cellClass: (p) => (isZero(p.value) ? ['ag-right-aligned-cell', 'text-secondary'] : ['ag-right-aligned-cell']),
    ...extra,
  };
}
function gridCol(c) {
  // Pinned next to the date, so it is in view however far the table is scrolled.
  if (c.kind === 'choker') return numCol(c.label, (p) => c.get(p.data), 'pct', { width: 100, pinned: 'left', cellRenderer: (p) => inCell(chokerBadge(p.value)) });
  if (c.pct) return numCol(c.label, (p) => c.get(p.data), c.kind, { width: 145, cellRenderer: (p) => kgPct(p.value, c.pct(p.data)) });
  if (c.kind === 'text') return { headerName: c.label, valueGetter: (p) => c.get(p.data) || '', minWidth: c.width || 140, ...(c.width ? { width: c.width } : {}), ...(c.flex ? { flex: 1, tooltipValueGetter: (p) => p.value } : {}) };
  if (c.kind === 'action') return { headerName: c.label, valueGetter: (p) => c.get(p.data), cellRenderer: (p) => actionBadge(p.data), minWidth: 130, width: 130 };
  return numCol(c.label, (p) => c.get(p.data), c.kind);
}
const dateCol = { headerName: 'Date', field: 'date', width: 170, minWidth: 150, pinned: 'left', valueFormatter: (p) => dayLabel(p.value) };

function actionButtons(r, { onEdit, onDelete, onPrint }) {
  return h('div', { class: 'd-flex align-items-center gap-1 h-100' },
    onPrint && r.type === 'GATE_PASS' && h('button', { type: 'button', class: 'btn btn-sm btn-icon btn-ghost-secondary', 'aria-label': 'Print gate pass', title: 'Print this gate pass', onclick: () => onPrint(r) }, icon('printer')),
    onEdit && Calc.canEdit(r) && h('button', { type: 'button', class: 'btn btn-sm btn-icon btn-ghost-primary', 'aria-label': 'Edit entry', title: 'Edit this entry', onclick: () => onEdit(r) }, icon('pencil')),
    onDelete && h('button', { type: 'button', class: 'btn btn-sm btn-icon btn-ghost-danger', 'aria-label': 'Delete entry', title: 'Delete this entry', onclick: () => onDelete(r) }, icon('trash')));
}

// One small table in the day drawer.
// total: a bold last line (a row shaped like an entry), or none.
function entryTable(title, cols, rows, handlers, testId, total) {
  const cell = (c, r) => {
    const v = c.get(r);
    if (c.kind === 'action') return h('td', {}, actionBadge(r));
    if (c.kind === 'text') return h('td', { class: c.flex ? '' : 'text-nowrap' }, v || '');
    if (c.kind === 'choker') return h('td', { class: 'text-end text-nowrap' }, chokerBadge(v));
    return h('td', { class: 'text-end text-nowrap' + (isZero(v) ? ' text-secondary' : '') }, c.pct ? kgPct(v, c.pct(r)) : show(c.kind, v));
  };
  const body = rows.length === 0 ? h('div', { class: 'card-body text-secondary' }, 'Nothing entered.') : h('div', { class: 'table-responsive' },
    h('table', { class: 'table table-sm table-vcenter card-table' },
      h('thead', {}, h('tr', {}, cols.map((c) => h('th', { class: c.kind === 'text' || c.kind === 'action' ? '' : 'text-end' }, c.label)), h('th', { class: 'w-1' }))),
      h('tbody', {}, rows.map((r) => h('tr', { class: redLine(r) ? 'table-danger' : null, 'data-choker-over': redLine(r) ? '' : null }, cols.map((c) => cell(c, r)), h('td', {}, actionButtons(r, handlers)))),
        total && rows.length > 1 && h('tr', { class: 'fw-bold' + (redLine(total) ? ' table-danger' : '') }, cols.map((c, i) => (i === 0 ? h('td', {}, 'Total') : cell(c, total))), h('td')))));
  return h('div', { class: 'card mb-3', 'data-testid': testId }, h('div', { class: 'card-header' }, h('h3', { class: 'card-title' }, title)), body);
}

const drawer = () => tabler.Offcanvas.getOrCreateInstance($('dayDrawer'));
// A production line (an hour, an old whole day, a day of the By day table, a total) with Choker at or over the limit.
const redLine = (r) => (r.choker_pct != null ? over(r.choker_pct) : Calc.PRODUCTION_TYPES.includes(r.type) || (r.isTotal && r.type === 'PRODUCTION') ? over(totals(r).chokerPct) : false);

/**
 * The table card. handlers: { onEdit(row), onDelete(row) }. Returns { el, setRows(rows) }.
 * defaultMonth (YYYY-MM): the date pickers open on that month.
 */
export function createEntriesGrid(handlers, { defaultMonth } = {}) {
  let rows = [], view = 'day', open = null, grid = null;
  const countEl = h('span', { 'data-testid': 'grid-count' });
  const oldBtn = h('button', { type: 'button', class: 'btn btn-link btn-sm px-0', 'data-testid': 'old-note', hidden: true, onclick: () => openDrawer('old') });
  const viewSwitch = segmented('Entry type', VIEWS, view, (v) => { view = v; build(); });
  viewSwitch.el.setAttribute('data-testid', 'view-switch');
  const from = h('input', { type: 'date', class: 'form-control', id: 'from' + Math.random().toString(36).slice(2), 'aria-label': 'Date from' });
  const to = h('input', { type: 'date', class: 'form-control', 'aria-label': 'Date to' });
  if (defaultMonth) { from.min = to.min = defaultMonth + '-01'; from.max = to.max = Calc.lastDayOfMonth(defaultMonth); }
  const clearBtn = h('button', { type: 'button', class: 'btn', disabled: true, onclick: () => { from.value = ''; to.value = ''; update(); } }, icon('calendar-x'), 'Clear filters');
  const dayHint = h('div', { class: 'card-body border-bottom py-2 text-secondary small' }, icon('info-circle'), ' Click a day to see its entries, and to edit or delete one.');
  const gridBox = h('div', { 'data-testid': 'entries-grid', role: 'region', 'aria-label': 'Entries' });
  const el = h('div', { class: 'card' },
    h('div', { class: 'card-header' }, viewSwitch.el, h('div', { class: 'card-actions text-secondary text-end' }, countEl, h('div', {}, oldBtn))),
    h('div', { class: 'card-body border-bottom' }, h('div', { class: 'row g-2 align-items-end' },
      h('div', { class: 'col-sm-3 col-lg-2' }, h('label', { class: 'form-label', for: from.id }, 'Date'), from),
      h('div', { class: 'col-sm-3 col-lg-2' }, h('label', { class: 'form-label' }, 'To (optional)'), to),
      h('div', { class: 'col-auto' }, clearBtn),
      h('div', { class: 'col text-secondary small' }, 'One day: pick it in Date. A range: pick Date and To.'))),
    dayHint, gridBox);
  from.addEventListener('change', update);
  to.addEventListener('change', update);

  const shown = () => rows.filter((r) => inRange(r.date, from.value, to.value));
  // The products with columns: every current one, and Dalia only when these rows have Dalia (old entries).
  const products = () => Calc.shownProducts((p) => rows.some((r) => Number(r[p.col])));
  let cols = entryCols(Calc.shownProducts(() => false));
  const oldRows = () => Calc.sortNewestFirst(rows.filter((r) => !Calc.TYPES[r.type]));

  function data() {
    const inDates = shown();
    if (view === 'day') {
      const d = Calc.dailySummary(inDates);
      return { rowData: d.days, pinned: [{ isTotal: true, date: 'Total', ...d.total }], total: Calc.dailySummary(rows).days.length, unit: 'days' };
    }
    const mine = Calc.sortNewestFirst(inDates.filter((r) => inView(view, r)));
    return { rowData: mine, pinned: [totalOf(view, mine)], total: rows.filter((r) => inView(view, r)).length, unit: 'entries' };
  }

  function columns() {
    if (view === 'day') {
      const sum = (headerName, field, kind, extra) => numCol(headerName, (p) => p.data[field], kind, { colId: field, ...extra });
      // A product's kg in a day shows its % of the day's packed total (D-059).
      const prod = (p) => { const col = Calc.productByLabel(p).col; return sum(p + ' kg', col, 'kg', { width: 145, cellRenderer: (x) => kgPct(x.value, pctOf(x.value, x.data.products_kg)) }); };
      return [
        dateCol,
        { headerName: 'Wheat bought', children: [sum('Bags', 'wheat_bags', 'n'), sum('Kg', 'wheat_kg', 'kg'), sum('Amount ₹', 'wheat_amount', 'rs')] },
        { headerName: 'Production', children: [sum('Wheat bags', 'prod_bags', 'n'), sum('Wheat kg', 'prod_kg', 'kg'),
          ...products().map(prod), sum('Total products kg', 'products_kg', 'kg'), sum('Choker %', 'choker_pct', 'pct', { width: 100, pinned: 'left', cellRenderer: (x) => inCell(chokerBadge(x.value)) }), sum('Bags packed', 'packed_bags', 'n'),
          sum('Wastage kg', 'wastage_kg', 'kg'), sum('Recovery %', 'recovery_pct', 'pct'), sum('Hours', 'hours', 'n')] },
        { headerName: 'Empty bags', children: [sum('Sold', 'bags_sold', 'n'), sum('₹ from sales', 'bags_sold_amount', 'rs'), sum('Discarded', 'bags_discarded', 'n')] },
        { headerName: 'Gate passes', children: [sum('Passes', 'gp_passes', 'n'), sum('Bags', 'gp_bags', 'n'), sum('Kg', 'gp_kg', 'kg'), sum('Amount ₹', 'gp_amount', 'rs')] },
        { headerName: '', colId: 'view', width: 100, pinned: 'right', sortable: false, resizable: false,
          cellRenderer: (p) => (p.data.isTotal ? null : h('div', { class: 'd-flex align-items-center h-100' },
            h('button', { type: 'button', class: 'btn btn-sm', 'aria-label': `View ${p.data.date}`, onclick: (e) => { e.stopPropagation(); openDrawer(p.data.date); } }, icon('eye'), 'View'))) },
      ];
    }
    const out = [dateCol, ...cols[view].map(gridCol)];
    out.push({ headerName: '', colId: 'actions', width: view === 'GATE_PASS' ? 130 : 96, pinned: 'right', sortable: false, resizable: false,
      cellRenderer: (p) => (p.data.isTotal ? null : actionButtons(p.data, handlers)) });
    return out;
  }

  // A new grid for each view (its columns differ), as v1 did.
  function build() {
    grid?.destroy();
    shownKey = buildKey();
    cols = entryCols(products());
    const { createGrid, themeQuartz, ModuleRegistry, AllCommunityModule } = agGrid;
    if (ModuleRegistry && AllCommunityModule) ModuleRegistry.registerModules([AllCommunityModule]);
    const d = data();
    grid = createGrid(gridBox, {
      theme: themeQuartz,
      rowData: d.rowData,
      pinnedBottomRowData: d.pinned,
      columnDefs: columns(),
      defaultColDef: { sortable: true, filter: false, resizable: true, suppressHeaderMenuButton: true, suppressHeaderFilterButton: true },
      getRowId: (p) => (p.data.isTotal ? 'total' : view === 'day' ? 'd' + p.data.date : p.data.id || p.data.created_at + p.data.date),
      getRowClass: (p) => [p.node.rowPinned ? 'fw-bold' : '', (view === 'day' || view === 'PRODUCTION') && redLine(p.data) ? 'text-danger' : ''].join(' ').trim(),
      onRowClicked: view === 'day' ? (e) => { if (!e.node.rowPinned) openDrawer(e.data.date); } : undefined,
      domLayout: 'autoHeight',
      pagination: true,
      paginationPageSize: 50,
      overlayNoRowsTemplate: 'No entries to show.',
      suppressColumnVirtualisation: true,
      animateRows: false,
    });
    gridBox.dataset.view = view;
    dayHint.hidden = view !== 'day';
    showCount(d);
  }

  function showCount(d) {
    countEl.textContent = `Showing ${fmt(d.rowData.length)} of ${fmt(d.total)} ${d.unit}`;
    gridBox.dataset.rowCount = d.rowData.length;
    const old = oldRows().length;
    oldBtn.hidden = !old;
    oldBtn.textContent = `${fmt(old)} old ${old === 1 ? 'entry' : 'entries'} hidden · Show`;
    clearBtn.disabled = !from.value && !to.value;
  }

  // A new grid when the product columns or the Choker limit change (the red lines and badges are drawn once per row).
  let shownKey = '';
  const buildKey = () => products().join() + '|' + Config.chokerLimit();
  function update() {
    if (!grid || buildKey() !== shownKey) { build(); return; }
    const d = data();
    grid.setGridOption('rowData', d.rowData);
    grid.setGridOption('pinnedBottomRowData', d.pinned);
    showCount(d);
    if (open && $('dayDrawer').dataset.owner === el.dataset.owner) {
      fillDrawer();
      // The button that had focus may be gone (a deleted entry): keep focus in the drawer so Esc still closes it.
      if (!$('dayDrawer').contains(document.activeElement)) $('dayDrawer').focus();
    }
  }

  // open: a date (that day's entries) or 'old' (the old hidden entries).
  el.dataset.owner = Math.random().toString(36).slice(2);
  function fillDrawer() {
    const dayRows = open !== 'old' ? Calc.sortNewestFirst(rows.filter((r) => r.date === open)) : [];
    const edit = handlers.onEdit && ((r) => { drawer().hide(); handlers.onEdit(r); });
    const hs = { onEdit: edit, onDelete: handlers.onDelete, onPrint: handlers.onPrint };
    const oldShown = open === 'old' ? oldRows() : dayRows.filter((r) => !Calc.TYPES[r.type]);
    const prodRows = dayRows.filter((r) => inView('PRODUCTION', r));
    const day = Calc.summarize(prodRows);
    $('dayDrawerTitle').textContent = open === 'old' ? 'Old entries (not in the table or totals)' : dayLabel(open);
    $('dayDrawerBody').replaceChildren(
      ...(open !== 'old' ? [
        entryTable('Wheat bought', cols.WHEAT_IN, dayRows.filter((r) => r.type === 'WHEAT_IN'), hs, 'day-wheat'),
        // The day's hours in shift order, with the day's total (the hourly sheet's day row) and its bags by size.
        entryTable('Production by hour', cols.PRODUCTION, prodRows.slice().reverse(), hs, 'day-production', totalOf('PRODUCTION', prodRows)),
        ...(Object.keys(day.produced.bySize).length ? [h('div', { class: 'card mb-3', 'data-testid': 'day-bag-sizes' }, h('div', { class: 'card-header' }, h('h3', { class: 'card-title' }, 'Bags packed by size')),
          bagTable(Calc.shownProducts((p) => day.produced.byProduct[p.label] !== 0), day.produced.byProduct, day.produced.bySize, 'day-sizes'))] : []),
        entryTable('Empty bags', cols.BAGS, dayRows.filter((r) => BAG_TYPES.includes(r.type)), hs, 'day-bags'),
        entryTable('Gate passes', cols.GATE_PASS, dayRows.filter((r) => r.type === 'GATE_PASS'), hs, 'day-gate-passes'),
        ...(dayRows.some((r) => r.type === 'STOCK_ADJUST') ? [entryTable('Product stock corrections', cols.STOCK_ADJUST, dayRows.filter((r) => r.type === 'STOCK_ADJUST'), hs, 'day-stock')] : []),
      ] : []),
      ...(open === 'old' || oldShown.length ? [entryTable('Old entries', OLD_COLS, oldShown, { onDelete: handlers.onDelete }, 'day-old')] : []));
  }
  function openDrawer(what) {
    open = what;
    $('dayDrawer').dataset.owner = el.dataset.owner;
    $('dayDrawer').addEventListener('hidden.bs.offcanvas', () => { open = null; }, { once: true });
    fillDrawer();
    drawer().show();
  }

  return {
    el,
    setRows(next) { rows = next; update(); },
    // Clear the dates (History: another month starts with its filters cleared).
    reset(month) {
      from.value = ''; to.value = '';
      if (month) { from.min = to.min = month + '-01'; from.max = to.max = Calc.lastDayOfMonth(month); }
    },
  };
}
