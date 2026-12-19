// The entry forms: Wheat bought, Production, Empty bags (sell / discard), in a card with horizontal tabs.
// Every check comes from Calc.buildEntry (js/calc.js); the store runs it again when it saves.
// Edit (D-038): the saved row opens in its own form, prefilled; its date stays fixed (D-040) and the row
// is left out of the stock and bags-in-hand checks. Save changes shows before -> after and saves only after Yes.
// A failed save keeps the entry in the form and offers Try again.
import Calc from './calc.js';
import { api } from './api.js';
import { h, icon, toast, hideToast, confirmModal, changeTable } from './ui.js';
import { enterToNext, fmt, kg, rs, today } from './format.js';

const NUM = new Set(['bags', 'weight_kg', 'rate_per_kg', 'rate_per_bag', 'amount', ...Calc.PRODUCT_COLS, 'pass_no', 'filling_kg', 'kanta_kg']);
// Number fields accept "1,00,000" and spaces (and a typed − minus); the rules see the plain number.
export const clean = (name, v) => (NUM.has(name) ? String(v).replace(/[,\s]/g, '').replace(/\u2212/g, '-') : v);

let uid = 0;
function field(name, { label, required, type = 'text', money, placeholder, col = 'col-md-4' }) {
  const id = 'f' + (++uid);
  const input = h('input', { class: 'form-control', id, name, type, autocomplete: 'off', inputmode: NUM.has(name) ? 'decimal' : null, placeholder });
  const fb = h('div', { class: 'invalid-feedback', 'data-for': name });
  const hint = h('small', { class: 'form-hint', hidden: true });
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

/**
 * One entry form. build({ add, f }) lays out the fields (add(name, opts) returns the field's element)
 * and returns { el, render(check, values) } for its live parts.
 * ctx: { rows() -> all saved rows, onSaved() after a save, onDone() when an edit ends }.
 */
function entryForm({ type, label, saveLabel, describe, initial = {}, ctx, build }) {
  const fields = {};
  const f = { type, editing: null, showErrors: false, priceBy: initial.price_by || null, saving: false };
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

  function fill(input) {
    for (const [n, fl] of Object.entries(fields)) fl.input.value = input[n] ?? '';
    if (initial.price_by) f.priceBy = input.price_by || initial.price_by;
    body.reset?.();
  }

  // Clear the form (keepDate: after a save, the same date stays) or, with a row, prefill it for editing.
  f.load = (row, keepDate = false) => {
    f.editing = row || null;
    f.showErrors = false;
    const date = (keepDate && fields.date.input.value) || today();
    fill(row ? Calc.inputFromRow(row) : { date, ...initial });
    fields.date.input.disabled = !!row;
    fields.date.hint.hidden = !row;
    fields.date.hint.textContent = 'The date of a saved entry cannot be changed';
    cancelBtn.hidden = !row;
    saveText.textContent = row ? 'Save changes' : saveLabel;
    render();
  };
  f.render = render;
  f.focusFirst = () => { const el = form.querySelector('input:not([disabled]):not([type="date"])'); if (el) el.focus(); };
  f.setOff = (off) => { for (const el of form.elements) if (el !== cancelBtn) el.disabled = off || (el === fields.date.input && !!f.editing); };

  form.addEventListener('input', render);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (f.saving) return;
    const c = render();
    if (c.error) {
      f.showErrors = true;
      render();
      const bad = form.querySelector('.is-invalid');
      if (bad) bad.focus();
      return;
    }
    const input = f.values();
    if (!f.editing) { await save(input); return; }
    const changes = Calc.changedFields(f.editing, c.row);
    if (!changes.length) {
      toast({ kind: 'info', title: 'Nothing changed', message: 'The entry is the same as before.' });
      ctx.onDone();
      return;
    }
    const yes = await confirmModal({
      title: 'Save these changes?',
      body: [h('div', {}, `Entry from ${f.editing.date}. Check each change before you save.`), changeTable(changes)],
      ok: 'Yes, save changes', cancel: 'Go back',
    });
    if (yes) await save(input);
  });

  // On a failed save the entry stays in the form; Try again saves the same thing.
  async function save(input) {
    const editing = f.editing;
    f.saving = true;
    saveBtn.classList.add('btn-loading');
    hideToast('save-failed');
    try {
      const res = editing ? await api.updateEntry(editing.date, editing.id, input) : await api.addEntry(input);
      if (!res.ok) {
        toast({ kind: 'danger', id: 'save-failed', title: 'Not saved', message: res.error, sticky: true, actions: [{ label: 'Try again', onClick: () => save(input) }] });
        return;
      }
      toast({ kind: 'success', title: editing ? 'Changes saved' : 'Saved', message: describe(res.row) });
      if (res.warning) toast({ kind: 'warning', title: 'Note', message: res.warning, sticky: true });
      if (editing) { await ctx.onSaved(); ctx.onDone(); return; }
      f.load(null, true);
      await ctx.onSaved();
      f.focusFirst();
    } finally {
      f.saving = false;
      saveBtn.classList.remove('btn-loading');
    }
  }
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

function productionForm(ctx) {
  let f;
  const stockText = h('p', { class: 'text-secondary' });
  const liveTotals = h('div', { class: 'datagrid' });
  const liveBox = h('div', { class: 'card card-sm mb-3' }, h('div', { class: 'card-body' }, liveTotals));
  const productsErr = h('div', { class: 'text-danger mt-2', role: 'alert', hidden: true });
  liveBox.firstChild.append(productsErr);
  const warn = h('div', { class: 'alert alert-warning', role: 'status', hidden: true });
  const item = (title, testId) => {
    const v = h('div', { class: 'datagrid-content fw-bold', 'data-testid': testId });
    liveTotals.append(h('div', { class: 'datagrid-item' }, h('div', { class: 'datagrid-title' }, title), v));
    return v;
  };
  const tProducts = item('Products total', 'live-products'), tWaste = item('Wastage', 'live-wastage'), tYield = item('Yield', 'live-yield');
  const tShares = item('Share of each product', 'live-shares');
  f = entryForm({
    type: 'PRODUCTION', label: 'Production', saveLabel: 'Save production', ctx,
    describe: (r) => `Production: ${fmt(r.bags)} bags, ${kg(r.weight_kg)} processed, ${kg(Calc.productionTotals(r).productsKg)} made`,
    build(b) {
      const row1 = h('div', { class: 'row' }, dateField(b.add), b.add('bags', { label: 'Wheat processed (bags)', required: true }), b.add('weight_kg', { label: 'Wheat processed (kg)', required: true }));
      const products = h('div', { class: 'row' }, Calc.PRODUCTS.map((p, i) => b.add(Calc.PRODUCT_COLS[i], { label: p, placeholder: '0', col: 'col-6 col-md-3 col-xl' })));
      return {
        el: h('div', {}, stockText, row1, h('h4', { class: 'mb-2' }, 'Products made (kg)'), products, liveBox, warn, h('div', { class: 'row' }, b.add('note', { label: 'Note (optional)', col: 'col-12' }))),
        render(c, v) {
          const t = Calc.productionTotals(v);
          tProducts.textContent = kg(t.productsKg); tWaste.textContent = kg(t.wastageKg); tYield.textContent = fmt(t.yieldPct) + '%';
          const sh = Calc.productShares(v);
          const made = Calc.PRODUCTS.filter((p) => sh[p] > 0);
          tShares.textContent = made.length ? made.map((p) => `${p} ${fmt(sh[p])}%`).join(' · ') : '–';
          const pe = b.f.showErrors ? c.errors.products : null;
          productsErr.hidden = !pe; productsErr.textContent = pe || '';
          liveBox.classList.toggle('border-danger', !!pe);
          const stock = Calc.wheatStock(b.f.otherRows());
          stockText.textContent = `One entry for the day: the wheat processed and the kg made of each product. Wheat in stock${b.f.editing ? ' (not counting this entry)' : ''}: ${fmt(stock.bags)} bags, ${kg(stock.kg)}.`;
          warn.hidden = !c.warnings.length;
          warn.replaceChildren(h('h4', { class: 'alert-title' }, 'Check the stock'), ...c.warnings.map((w) => h('div', {}, w)), h('div', {}, 'You can still save.'));
        },
      };
    },
  });
  return f;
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

// Opening stock or a stock count (D-052): kg to add per product, or with a minus to take off.
function stockForm(ctx) {
  const productsErr = h('div', { class: 'text-danger mb-3', role: 'alert', hidden: true });
  return entryForm({
    type: 'STOCK_ADJUST', label: 'Product stock correction', saveLabel: 'Save stock correction', ctx,
    describe: (r) => 'Stock correction: ' + Calc.PRODUCTS.map((p, i) => [p, Number(r[Calc.PRODUCT_COLS[i]])]).filter(([, v]) => v).map(([p, v]) => `${p} ${fmt(v)} kg`).join(', '),
    build(b) {
      const products = h('div', { class: 'row' }, Calc.PRODUCTS.map((p, i) => b.add(Calc.PRODUCT_COLS[i], { label: p, placeholder: '0', col: 'col-6 col-md-3 col-xl' })));
      return {
        el: h('div', {}, h('div', { class: 'row' }, dateField(b.add), b.add('note', { label: 'Note (optional)', placeholder: 'e.g. opening stock, stock count', col: 'col-md-8' })),
          h('h4', { class: 'mb-1' }, 'Kg to add to the stock'), h('p', { class: 'text-secondary small' }, 'For stock already in the mill (opening stock), or after counting: a plain number adds, a minus (−50) takes off.'),
          products, productsErr),
        render(c) {
          const pe = b.f.showErrors ? c.errors.products : null;
          productsErr.hidden = !pe; productsErr.textContent = pe || '';
        },
      };
    },
  });
}

const TABS = [
  { value: 'wheat', label: 'Wheat bought', icon: 'shopping-cart', types: ['WHEAT_IN'] },
  { value: 'production', label: 'Production', icon: 'building-factory-2', types: ['PRODUCTION'] },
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
  const forms = { WHEAT_IN: wheatForm(formCtx), PRODUCTION: productionForm(formCtx), EMPTY_BAGS_SOLD: sellForm(formCtx), EMPTY_BAGS_DISCARDED: discardForm(formCtx), STOCK_ADJUST: stockForm(formCtx) };
  Object.values(forms).forEach((f) => f.load(null));

  const tabLinks = TABS.map((t) => h('button', { type: 'button', class: 'nav-link', role: 'tab', 'data-tab': t.value, onclick: () => { if (!editing) { tab = t.value; render(); } } },
    icon(t.icon, 'me-2'), t.label));
  const header = h('div', { class: 'card-header' }, h('ul', { class: 'nav nav-tabs card-header-tabs', role: 'tablist', 'aria-label': 'New entry' }, tabLinks.map((l) => h('li', { class: 'nav-item', role: 'presentation' }, l))));

  const banner = h('div', { class: 'alert alert-info', 'data-testid': 'editing-banner', hidden: true });
  const panes = {
    wheat: h('div', { role: 'tabpanel' }, forms.WHEAT_IN.el),
    production: h('div', { role: 'tabpanel' }, forms.PRODUCTION.el),
  };
  // Empty bags: bags in hand, then Sell or Discard.
  const inHandEl = h('div', { class: 'h1 mb-0', 'data-testid': 'bags-in-hand' });
  const usableEl = h('div', { class: 'text-secondary', 'data-testid': 'bags-usable', hidden: true });
  const action = segmented('Empty bags action', [{ value: 'sell', label: 'Sell bags', icon: 'cash' }, { value: 'discard', label: 'Discard / lost', icon: 'trash' }], bagAction, (v) => { bagAction = v; render(); });
  const noBags = h('div', { class: 'alert alert-secondary', role: 'status', hidden: true },
    h('h4', { class: 'alert-title' }, 'No empty bags in hand'),
    h('div', { class: 'text-secondary' }, 'Empty bags come from Production entries: each wheat bag processed leaves one empty bag. Selling and discarding are off until there are bags in hand.'));
  panes.bags = h('div', { role: 'tabpanel' },
    h('div', { class: 'd-flex align-items-center justify-content-between flex-wrap gap-3 mb-3' }, h('div', {}, inHandEl, usableEl), action.el),
    noBags, forms.EMPTY_BAGS_SOLD.el, forms.EMPTY_BAGS_DISCARDED.el);

  // Product stock: kg in hand per product, then the correction form.
  const stockList = h('div', { class: 'datagrid mb-3', 'data-testid': 'product-stock' });
  panes.stock = h('div', { role: 'tabpanel' },
    h('p', { class: 'text-secondary' }, 'Product stock in hand = made (Production) + corrections − sent out on gate passes.'),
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
        h('div', {}, h('h4', { class: 'alert-title' }, `Editing entry from ${editing.date}`), h('div', { class: 'text-secondary' }, 'Change what is wrong and press Save changes. The date stays the same.')),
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
    const stock = Calc.productStock(rows);
    stockList.replaceChildren(...Calc.PRODUCTS.map((p) => h('div', { class: 'datagrid-item' }, h('div', { class: 'datagrid-title' }, p),
      h('div', { class: 'datagrid-content fw-bold' + (stock[p] < 0 ? ' text-danger' : ''), 'data-product': p }, kg(stock[p])))));
    Object.values(forms).forEach((f) => f.render());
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
