// The entry card: Wheat bought, Production (by the hour), Empty bags (sell / discard) and Product stock, in a card
// with horizontal tabs. Every check comes from Calc.buildEntry (js/entries.js); the store runs it again when it saves.
// Edit (D-038): the saved row opens in its own form, prefilled; its date stays fixed (D-040) and the row is left out
// of the stock and bags-in-hand checks. Save changes shows before -> after and saves only after Yes.
// A failed save keeps the entry in the form and offers Try again.
import Calc from './calc.js';
import * as Config from './config.js';
import { api } from './api.js';
import { h, icon, toast, confirmEdit, saveWithRetry, focusFirstError } from './ui.js';
import { enterToNext, fmt, kg, rs, today } from './format.js';
import { bagGrid, bagTable } from './bags.js';

const NUM = new Set(['bags', 'weight_kg', 'rate_per_kg', 'rate_per_bag', 'amount', 'pass_no', 'filling_kg', 'kanta_kg']);
// Number fields accept "1,00,000" and spaces (and a typed − minus); the rules see the plain number.
export const clean = (name, v) => (NUM.has(name) || name.startsWith('bags.') ? String(v).replace(/[,\s]/g, '').replace(/\u2212/g, '-') : v);

let uid = 0;
// One labelled field. type 'select' takes options [{ value, label }]. bare: a small box with a short label above it
// (a bag size in the bag grid); aria is then its full name.
// list: the id of a datalist of suggestions. Used by the gate pass page too.
export function field(name, { label, required, type = 'text', money, placeholder, col = 'col-md-4', options, bare, aria, list }) {
  const id = 'f' + (++uid);
  const isNum = NUM.has(name) || name.startsWith('bags.');
  const input = type === 'select'
    ? h('select', { class: 'form-select', id, name }, options.map((o) => h('option', { value: o.value }, o.label)))
    : h('input', { class: 'form-control' + (bare ? ' form-control-sm w-auto text-center' : ''), id, name, type, autocomplete: 'off', inputmode: isNum ? 'decimal' : null, placeholder, size: bare ? 4 : null, 'aria-label': aria, list });
  const fb = h('div', { class: 'invalid-feedback', 'data-for': name });
  const hint = h('small', { class: 'form-hint', hidden: true });
  if (bare) return { name, input, fb, hint, el: h('div', { class: 'col-auto' }, h('label', { class: 'form-label small text-secondary mb-0', for: id }, label), input, fb) };
  const control = money ? h('div', { class: 'input-group has-validation' }, h('span', { class: 'input-group-text' }, '₹'), input, fb) : [input, fb];
  const el = h('div', { class: col + ' mb-3' }, h('label', { class: 'form-label' + (required ? ' required' : ''), for: id }, label), control, hint);
  return { name, input, fb, hint, el };
}

// A Tabler segmented control used as a choice of two or more.
export function segmented(label, options, value, onChange, cls = '') {
  const nav = h('nav', { class: ('nav nav-segmented ' + cls).trim(), role: 'radiogroup', 'aria-label': label });
  const set = (v) => {
    value = v;
    for (const b of nav.children) { const on = b.dataset.value === v; b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on)); }
  };
  for (const o of options) {
    nav.append(h('button', { type: 'button', class: 'nav-link', role: 'radio', 'data-value': o.value, onclick: () => { set(o.value); onChange(o.value); } },
      o.icon && icon(o.icon), o.label));
  }
  set(value);
  return { el: nav, set, get: () => value, disable(off) { for (const b of nav.children) b.disabled = off; } };
}

// A box listing the problems (red) or notes that do not block (yellow), under the fields they belong to.
function messageBox(kind, title) {
  const el = h('div', { class: `alert alert-${kind}`, role: kind === 'danger' ? 'alert' : 'status', hidden: true });
  return { el, show(lines, footer) { el.hidden = !lines.length; el.replaceChildren(h('h4', { class: 'alert-title' }, title), ...lines.map((w) => h('div', {}, w)), footer && h('div', {}, footer)); } };
}

/**
 * One entry form. build({ add, f }) lays out the fields (add(name, opts) returns the field's element)
 * and returns { el, render(check, values), reset?(), prepare?(row) } for its live parts. prepare(row) runs before the
 * form is filled (row: the entry being edited, or null) and when the data changes: the bag grid sets its sizes there.
 * ctx: { rows() -> all saved rows, onSaved() after a save, onDone() when an edit ends }.
 */
function entryForm({ type, label, saveLabel, describe, initial = {}, lockHint = 'The date of a saved entry cannot be changed', ctx, build }) {
  const fields = {};
  const f = { type, editing: null, showErrors: false, priceBy: initial.price_by || null };
  const add = (name, opts) => (fields[name] = field(name, opts)).el;
  const form = h('form', { novalidate: true, 'aria-label': label });
  const saveText = h('span', {}, saveLabel);
  const saveBtn = h('button', { type: 'submit', class: 'btn btn-primary' }, icon('device-floppy'), saveText);
  const cancelBtn = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => ctx.onDone() }, 'Cancel');
  const body = build({ add, f, fields, rerender: () => render() });
  form.append(body.el, h('div', { class: 'd-flex justify-content-end gap-2' }, cancelBtn, saveBtn));
  enterToNext(form);

  f.values = () => {
    const v = { type };
    for (const [n, fl] of Object.entries(fields)) v[n] = clean(n, fl.input.value);
    if (f.priceBy) v.price_by = f.priceBy;
    return v;
  };
  f.otherRows = () => (f.editing ? ctx.rows().filter((r) => r.id !== f.editing.id) : ctx.rows());
  const check = () => Calc.buildEntry(f.values(), ctx.rows(), f.editing && f.editing.id);

  function render() {
    const c = check();
    for (const [n, fl] of Object.entries(fields)) {
      const err = f.showErrors ? c.errors[n] : null;
      fl.input.classList.toggle('is-invalid', !!err);
      fl.fb.textContent = err || '';
    }
    body.render(c, f.values());
    return c;
  }

  // Clear the form (after a save: keep the date, and body.afterSave may move on, e.g. to the next hour) or, with a
  // row, prefill it for editing.
  f.load = (row, saved) => {
    f.editing = row || null;
    f.showErrors = false;
    body.prepare?.(f.editing);
    const date = (saved && fields.date.input.value) || today();
    const input = row ? Calc.inputFromRow(row) : { date, ...initial, ...(typeof initial.fresh === 'function' ? initial.fresh(saved) : {}) };
    for (const [n, fl] of Object.entries(fields)) fl.input.value = input[n] ?? '';
    if (initial.price_by) f.priceBy = input.price_by || initial.price_by;
    body.reset?.();
    fields.date.input.disabled = !!row;
    fields.date.hint.hidden = !row;
    fields.date.hint.textContent = lockHint;
    cancelBtn.hidden = !row;
    saveText.textContent = row ? 'Save changes' : saveLabel;
    render();
  };
  f.render = render;
  f.sync = () => body.prepare?.(f.editing);
  f.focusFirst = () => { const el = form.querySelector('input:not([disabled]):not([type="date"])'); if (el) el.focus(); };
  f.setOff = (off) => { for (const el of form.elements) if (el !== cancelBtn) el.disabled = off || (el === fields.date.input && !!f.editing); };

  form.addEventListener('input', render);
  form.addEventListener('change', render);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const c = render();
    if (c.error) { f.showErrors = true; render(); focusFirstError(form); return; }
    const input = f.values();
    if (f.editing) {
      const yes = await confirmEdit(Calc.changedFields(f.editing, c.row), `Entry from ${f.editing.date}. Check each change before you save.`);
      if (yes === null) { ctx.onDone(); return; }
      if (!yes) return;
    }
    const editing = f.editing;
    await saveWithRetry(saveBtn, () => (editing ? api.updateEntry(editing.date, editing.id, input) : api.addEntry(input)), async (res) => {
      toast({ kind: 'success', title: editing ? 'Changes saved' : 'Saved', message: describe(res.row) });
      if (editing) { await ctx.onSaved(); ctx.onDone(); return; }
      f.load(null, res.row);
      await ctx.onSaved();
      f.focusFirst();
    });
  });
  f.el = form;
  return f;
}

const dateField = (add) => add('date', { label: 'Date', required: true, type: 'date' });

// Price as EITHER a rate OR the total; the other one is shown worked out.
function priceFields({ add, f, rerender }, rateField, unit) {
  const rateEl = add(rateField, { label: `Rate (₹ per ${unit})`, money: true, placeholder: `₹ per ${unit}`, col: '' });
  const totalEl = add('amount', { label: 'Total price (₹)', money: true, placeholder: 'Total ₹', col: '' });
  rateEl.classList.remove('mb-3'); totalEl.classList.remove('mb-3');
  const worked = h('div', { class: 'form-hint', 'data-testid': 'price-worked' });
  const seg = segmented('Enter price as', [{ value: 'rate', label: `Rate per ${unit}` }, { value: 'total', label: 'Total price' }], f.priceBy || 'rate',
    (v) => { f.priceBy = v; show(); rerender(); }, 'mb-2');
  const show = () => { rateEl.hidden = f.priceBy !== 'rate'; totalEl.hidden = f.priceBy === 'rate'; };
  show();
  const el = h('div', { class: 'col-md-4 mb-3' }, h('div', { class: 'form-label' }, 'Price'), seg.el, rateEl, totalEl, worked);
  return {
    el,
    reset() { seg.set(f.priceBy || 'rate'); show(); },
    render(qty) {
      const v = f.values();
      const rate = Number(v[rateField]) || 0, total = Number(v.amount) || 0;
      worked.textContent = f.priceBy === 'rate'
        ? (qty > 0 && rate > 0 ? `Total: ${rs(Calc.round2(qty * rate))}` : '')
        : (qty > 0 && total > 0 ? `Rate: ${rs(Calc.round2(total / qty))} per ${unit}` : '');
    },
  };
}

function wheatForm(ctx) {
  return entryForm({
    type: 'WHEAT_IN', label: 'Wheat bought', saveLabel: 'Save wheat bought', initial: { price_by: 'rate' }, ctx,
    describe: (r) => `Wheat bought: ${fmt(r.bags)} bags, ${kg(r.weight_kg)}, ${rs(r.amount)}`,
    build(b) {
      const row1 = h('div', { class: 'row' }, dateField(b.add), b.add('bags', { label: 'Bags', required: true }), b.add('weight_kg', { label: 'Weight (kg)', required: true }));
      const price = priceFields(b, 'rate_per_kg', 'kg');
      const row2 = h('div', { class: 'row' }, price.el, b.add('party', { label: 'Supplier (optional)' }), b.add('note', { label: 'Note (optional)' }));
      return { el: h('div', {}, row1, row2), reset: price.reset, render: (c, v) => price.render(Number(v.weight_kg) || 0) };
    },
  });
}

// Production of one hour (D-054), as on the mill's hourly sheet: the hour, the wheat used (optional), and the bags
// packed of each size; total kg, bags and recovery % are worked out as you type.
const HOURS = Array.from({ length: 24 }, (_, i) => ({ value: Calc.hourValue(i), label: Calc.hourLabel(i) }));
function productionForm(ctx) {
  const stockText = h('p', { class: 'text-secondary' });
  const live = h('div', { class: 'datagrid' });
  const productsErr = h('div', { class: 'text-danger mt-2', role: 'alert', hidden: true });
  const liveBox = h('div', { class: 'card card-sm mb-3' }, h('div', { class: 'card-body' }, live, productsErr));
  const warn = messageBox('warning', 'Check the stock');
  const item = (title, testId) => {
    const v = h('div', { class: 'datagrid-content fw-bold', 'data-testid': testId });
    live.append(h('div', { class: 'datagrid-item' }, h('div', { class: 'datagrid-title' }, title), v));
    return v;
  };
  const tKg = item('Packed weight', 'live-products'), tBags = item('Bags packed', 'live-bags'), tRec = item('Recovery', 'live-recovery'), tDiff = item('Difference (wheat − packed)', 'live-wastage');
  const tShares = item('Share of each product', 'live-shares');
  const tChoker = item('Choker (Mota + Fine)', 'live-choker');
  const chokerWarn = h('div', { class: 'alert alert-danger', role: 'alert', 'data-testid': 'choker-warning', hidden: true });
  const nowHour = () => Calc.hourValue(new Date().getHours());
  return entryForm({
    type: 'PRODUCTION_HOUR', label: 'Production', saveLabel: 'Save production', ctx,
    // A new form opens on the hour now; after a save it moves on to the next hour of the same date.
    initial: { fresh: (saved) => ({ hour: saved ? Calc.hourValue((Calc.hourIndex(saved.hour) + 1) % 24) : nowHour() }) },
    describe: (r) => `Production ${r.date}, ${Calc.hourLabel(r.hour)}: ${fmt(Calc.productionTotals(r).bags)} bags, ${kg(Calc.productionTotals(r).productsKg)}`,
    build(b) {
      const row1 = h('div', { class: 'row' }, dateField(b.add), b.add('hour', { label: 'Hour', required: true, type: 'select', options: HOURS, col: 'col-md-3' }),
        b.add('weight_kg', { label: 'Wheat used (kg)', placeholder: 'Optional', col: 'col-md-3' }), b.add('bags', { label: 'Wheat bags', placeholder: 'Optional', col: 'col-md-2' }));
      const grid = bagGrid(b);
      return {
        el: h('div', {}, stockText, row1, grid.el, liveBox, chokerWarn, warn.el, h('div', { class: 'row' }, b.add('note', { label: 'Note (optional)', col: 'col-12' }))),
        // The sizes in Settings, and when editing the hour's own sizes too (a size removed since stays, D-061).
        prepare: (row) => grid.sync(row ? Calc.parseBags(row.bags_by_size) : {}),
        render(c, v) {
          grid.render(v);
          const by = Calc.bagTotals(Calc.bagsFromInput(v));
          const kgs = Calc.round2(Object.values(by.kg).reduce((a, x) => a + x, 0));
          const wheat = Number(v.weight_kg) || 0;
          tKg.textContent = kg(kgs);
          tBags.textContent = fmt(Object.values(by.bags).reduce((a, x) => a + x, 0));
          tRec.textContent = wheat > 0 ? fmt(Calc.round2((kgs / wheat) * 100)) + '%' : '–';
          tDiff.textContent = wheat > 0 ? kg(Calc.round2(wheat - kgs)) : '–';
          const sh = Calc.productShares(by.kg);
          const made = Calc.PRODUCTS.filter((p) => sh[p] > 0);
          tShares.textContent = made.length ? made.map((p) => `${p} ${fmt(sh[p])}%`).join(' · ') : '–';
          // Choker % (D-059): at or over the limit in Settings shows red, with a note; it does not block the save.
          const ck = Calc.chokerPct(by.kg), limit = Config.chokerLimit(), over = Calc.chokerOver(ck, limit);
          tChoker.replaceChildren(kgs > 0 ? h('span', { class: 'badge ' + (over ? 'bg-danger text-danger-fg' : 'bg-success-lt') }, fmt(ck) + '%') : '–', h('span', { class: 'text-secondary fw-normal ms-1 small' }, `limit ${fmt(limit)}%`));
          chokerWarn.hidden = !over;
          if (over) chokerWarn.replaceChildren(h('h4', { class: 'alert-title' }, `Choker is ${fmt(ck)}% of this hour's packing`), h('div', {}, `That is at or over the limit of ${fmt(limit)}% (Choker Mota + Choker Fine). Check the mill and the operator. You can still save.`));
          const pe = b.f.showErrors ? c.errors.products : null;
          productsErr.hidden = !pe; productsErr.textContent = pe || '';
          liveBox.classList.toggle('border-danger', !!pe);
          const stock = Calc.wheatStock(b.f.otherRows());
          stockText.textContent = `One entry per hour: the bags packed of each size. Wheat used is optional (for example once for the shift). Wheat in stock${b.f.editing ? ' (not counting this entry)' : ''}: ${fmt(stock.bags)} bags, ${kg(stock.kg)}.`;
          warn.show(c.warnings, 'You can still save.');
        },
      };
    },
  });
}

function sellForm(ctx) {
  return entryForm({
    type: 'EMPTY_BAGS_SOLD', label: 'Sell bags', saveLabel: 'Save bags sold', initial: { price_by: 'rate' }, ctx,
    describe: (r) => `Sold ${fmt(r.bags)} empty bags for ${rs(r.amount)}`,
    build(b) {
      const price = priceFields(b, 'rate_per_bag', 'bag');
      return {
        el: h('div', {}, h('div', { class: 'row' }, dateField(b.add), b.add('bags', { label: 'Bags sold', required: true }), price.el),
          h('div', { class: 'row' }, b.add('party', { label: 'Buyer (optional)', col: 'col-md-6' }), b.add('note', { label: 'Note (optional)', col: 'col-md-6' }))),
        reset: price.reset,
        render: (c, v) => price.render(Number(v.bags) || 0),
      };
    },
  });
}

function discardForm(ctx) {
  return entryForm({
    type: 'EMPTY_BAGS_DISCARDED', label: 'Discard bags', saveLabel: 'Save bags discarded', ctx,
    describe: (r) => `Discarded ${fmt(r.bags)} empty bags`,
    build(b) {
      return { el: h('div', { class: 'row' }, dateField(b.add), b.add('bags', { label: 'Bags discarded / lost', required: true }), b.add('note', { label: 'Reason (optional)', placeholder: 'e.g. torn' })), render() {} };
    },
  });
}

// Opening stock or a stock count (D-052, D-057): bags of each size to add, or with a minus to take off.
function stockForm(ctx) {
  const productsErr = h('div', { class: 'text-danger mb-3', role: 'alert', hidden: true });
  return entryForm({
    type: 'STOCK_ADJUST', label: 'Product stock correction', saveLabel: 'Save stock correction', ctx,
    describe: (r) => 'Stock correction: ' + Calc.describeFields({ bags_by_size: r.bags_by_size }),
    build(b) {
      const grid = bagGrid(b, { minus: true });
      return {
        // Sizes in Settings, sizes that still have stock (so they can be counted off), and an edited row's own sizes.
        prepare: (row) => grid.sync(Calc.addBags(Calc.bagStock(b.f.otherRows()), row ? Calc.parseBags(row.bags_by_size) : {})),
        el: h('div', {}, h('div', { class: 'row' }, dateField(b.add), b.add('note', { label: 'Note (optional)', placeholder: 'e.g. opening stock, stock count', col: 'col-md-8' })),
          h('h4', { class: 'mb-1' }, 'Bags to add to the stock'), h('p', { class: 'text-secondary small' }, 'For stock already in the mill (opening stock), or after counting: a plain number adds bags, a minus (−5) takes them off.'),
          grid.el, productsErr),
        render(c, v) {
          grid.render(v);
          const pe = b.f.showErrors ? c.errors.products : null;
          productsErr.hidden = !pe; productsErr.textContent = pe || '';
        },
      };
    },
  });
}

const TABS = [
  { value: 'wheat', label: 'Wheat bought', icon: 'shopping-cart', types: ['WHEAT_IN'] },
  { value: 'production', label: 'Production', icon: 'building-factory-2', types: ['PRODUCTION_HOUR'] },
  { value: 'bags', label: 'Empty bags', icon: 'paper-bag', types: ['EMPTY_BAGS_SOLD', 'EMPTY_BAGS_DISCARDED'] },
  { value: 'stock', label: 'Product stock', icon: 'building-warehouse', types: ['STOCK_ADJUST'] },
];

/**
 * The entry card. ctx: { rows(), onSaved(), onEditEnd() }.
 * Returns { el, edit(row), stopEditing(), refresh() }.
 */
export function createEntryCard(ctx) {
  let tab = 'wheat', editing = null, bagAction = 'sell';
  const formCtx = { rows: ctx.rows, onSaved: ctx.onSaved, onDone: () => stopEditing() };
  const forms = { WHEAT_IN: wheatForm(formCtx), PRODUCTION_HOUR: productionForm(formCtx), EMPTY_BAGS_SOLD: sellForm(formCtx), EMPTY_BAGS_DISCARDED: discardForm(formCtx), STOCK_ADJUST: stockForm(formCtx) };
  Object.values(forms).forEach((f) => f.load(null));

  const tabLinks = TABS.map((t) => h('button', { type: 'button', class: 'nav-link', role: 'tab', 'data-tab': t.value, onclick: () => { if (!editing) { tab = t.value; render(); } } },
    icon(t.icon, 'me-2'), t.label));
  const header = h('div', { class: 'card-header' }, h('ul', { class: 'nav nav-tabs card-header-tabs', role: 'tablist', 'aria-label': 'New entry' }, tabLinks.map((l) => h('li', { class: 'nav-item', role: 'presentation' }, l))));

  const banner = h('div', { class: 'alert alert-info', 'data-testid': 'editing-banner', hidden: true });
  const panes = {
    wheat: h('div', { role: 'tabpanel' }, forms.WHEAT_IN.el),
    production: h('div', { role: 'tabpanel' }, forms.PRODUCTION_HOUR.el),
  };
  // Empty bags: bags in hand, then Sell or Discard.
  const inHandEl = h('div', { class: 'h1 mb-0', 'data-testid': 'bags-in-hand' });
  const usableEl = h('div', { class: 'text-secondary', 'data-testid': 'bags-usable', hidden: true });
  const action = segmented('Empty bags action', [{ value: 'sell', label: 'Sell bags', icon: 'cash' }, { value: 'discard', label: 'Discard / lost', icon: 'trash' }], bagAction, (v) => { bagAction = v; render(); });
  const noBags = h('div', { class: 'alert alert-secondary', role: 'status', hidden: true },
    h('h4', { class: 'alert-title' }, 'No empty bags in hand'),
    h('div', { class: 'text-secondary' }, 'Empty bags come from Production entries: each wheat bag used leaves one empty bag. Selling and discarding are off until there are bags in hand.'));
  panes.bags = h('div', { role: 'tabpanel' },
    h('div', { class: 'd-flex align-items-center justify-content-between flex-wrap gap-3 mb-3' }, h('div', {}, inHandEl, usableEl), action.el),
    noBags, forms.EMPTY_BAGS_SOLD.el, forms.EMPTY_BAGS_DISCARDED.el);

  // Product stock: kg and bags of each size in hand per product, then the correction form.
  const stockList = h('div', { class: 'card mb-3' });
  panes.stock = h('div', { role: 'tabpanel' },
    h('p', { class: 'text-secondary' }, 'Product stock in hand = packed (Production) + corrections − sent out on gate passes. Bags by size come from the hourly entries and bag counts; production entered before v3 is in the kg only.'),
    stockList, h('h3', { class: 'mb-2' }, 'Correct the stock'), forms.STOCK_ADJUST.el);

  const el = h('div', { class: 'card' }, header, h('div', { class: 'card-body' }, banner, panes.wheat, panes.production, panes.bags, panes.stock));

  function render() {
    const active = editing ? TABS.find((t) => t.types.includes(editing.type)).value : tab;
    tabLinks.forEach((l) => {
      const on = l.dataset.tab === active;
      l.classList.toggle('active', on);
      l.setAttribute('aria-selected', String(on));
      l.disabled = !!editing && !on;
    });
    for (const [k, p] of Object.entries(panes)) p.hidden = k !== active;
    banner.hidden = !editing;
    if (editing) {
      banner.replaceChildren(h('div', { class: 'd-flex align-items-center gap-3' }, h('div', {}, icon('pencil', 'alert-icon')),
        h('div', {}, h('h4', { class: 'alert-title' }, `Editing entry from ${editing.date}${editing.hour ? ', ' + Calc.hourLabel(editing.hour) : ''}`), h('div', { class: 'text-secondary' }, 'Change what is wrong and press Save changes. The date stays the same.')),
        h('button', { type: 'button', class: 'btn ms-auto', onclick: () => stopEditing() }, 'Cancel')));
    }
    // Empty bags
    const rows = ctx.rows();
    const inHand = Calc.bagsInHand(rows);
    const bagEdit = editing && editing.type.startsWith('EMPTY_BAGS') ? editing : null;
    const usable = bagEdit ? Calc.bagsInHand(rows.filter((r) => r.id !== bagEdit.id)) : inHand;
    const act = bagEdit ? (bagEdit.type === 'EMPTY_BAGS_SOLD' ? 'sell' : 'discard') : bagAction;
    action.set(act);
    action.disable(!!bagEdit);
    inHandEl.textContent = `Bags in hand: ${fmt(inHand)}`;
    usableEl.hidden = !bagEdit;
    if (bagEdit) usableEl.textContent = `This entry can use up to ${fmt(usable)} (its own ${fmt(bagEdit.bags)} count back in).`;
    noBags.hidden = usable > 0;
    forms.EMPTY_BAGS_SOLD.el.hidden = act !== 'sell';
    forms.EMPTY_BAGS_DISCARDED.el.hidden = act !== 'discard';
    forms.EMPTY_BAGS_SOLD.setOff(usable <= 0);
    forms.EMPTY_BAGS_DISCARDED.setOff(usable <= 0);
    if (active === 'stock') {
      const stock = Calc.productStock(rows), bags = Calc.bagStock(rows);
      stockList.replaceChildren(bagTable(Calc.shownProducts((p) => stock[p.label] !== 0), stock, bags, 'product-stock', 'In hand'));
    }
    Object.values(forms).forEach((f) => { f.sync(); f.render(); });
  }

  function edit(row) {
    if (editing) forms[editing.type].load(null);
    editing = row;
    forms[row.type].load(row);
    render();
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    forms[row.type].focusFirst();
  }
  // After Save or Cancel the same tab stays open, with an empty form.
  function stopEditing() {
    if (!editing) return;
    const t = editing.type;
    tab = TABS.find((x) => x.types.includes(t)).value;
    editing = null;
    forms[t].load(null);
    render();
    ctx.onEditEnd?.();
  }
  render();
  return { el, edit, stopEditing, refresh: render, get editing() { return editing; } };
}
