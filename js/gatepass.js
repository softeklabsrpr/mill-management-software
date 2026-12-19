// The Gate pass page (D-051): a pass for goods leaving the mill (party, vehicle, driver, items with bags x
// filling = weight, rate per bag -> amount, kanta weight), as on the mill's gate-pass register. Each item line is
// one GATE_PASS row of the month file. Every check comes from Calc.buildGatePass; the store runs it again.
// Edit: the pass opens in the form, its date fixed; Save changes shows before -> after and saves only after Yes.
// A failed save keeps the pass in the form and offers Try again. Print makes a slip with window.print().
import Calc from './calc.js';
import { api } from './api.js';
import { $, h, icon, toast, hideToast, confirmModal, changeTable } from './ui.js';
import { clean } from './forms.js';
import { dayLabel, enterToNext, fmt, kg, rs, today } from './format.js';

const HEAD = [
  ['pass_no', 'Gate pass no.', { required: true, col: 'col-sm-6 col-md-2' }],
  ['date', 'Date', { required: true, type: 'date', col: 'col-sm-6 col-md-2' }],
  ['party', 'Party name', { required: true, col: 'col-md-4', list: 'party' }],
  ['order_no', 'Order no. (optional)', { col: 'col-sm-6 col-md-2' }],
  ['invoice_no', 'Invoice no. (optional)', { col: 'col-sm-6 col-md-2' }],
  ['vehicle', 'Vehicle no. (optional)', { col: 'col-sm-6 col-md-3', list: 'vehicle' }],
  ['driver', 'Driver (optional)', { col: 'col-sm-6 col-md-3', list: 'driver' }],
  ['broker', 'Broker (optional)', { col: 'col-sm-6 col-md-3', list: 'broker' }],
  ['kanta_kg', 'Kanta weight, kg (optional)', { col: 'col-sm-6 col-md-3' }],
  ['note', 'Note (optional)', { col: 'col-12' }],
];
const LISTS = ['party', 'vehicle', 'driver', 'broker', 'product'];
const DEFAULT_FILLING = '50';

// Suggestions from earlier passes (the Excel "Master" lists, built from what was typed before).
function suggestions(rows, field) {
  const seen = new Map();
  for (const r of rows) if (r.type === 'GATE_PASS' && r[field]) seen.set(r[field].toLowerCase(), r[field]);
  const out = [...seen.values()].sort((a, b) => a.localeCompare(b));
  return field === 'product' ? [...Calc.PRODUCTS, ...out.filter((x) => !Calc.productOf(x))] : out;
}

// ---------- printing ----------
export const slipSettings = {
  get name() { return localStorage.getItem('mill.slipName') || ''; },
  set name(v) { localStorage.setItem('mill.slipName', v); },
  get rates() { return localStorage.getItem('mill.slipRates') !== '0'; },
  set rates(v) { localStorage.setItem('mill.slipRates', v ? '1' : '0'); },
};

// The printed slip: plain Tabler markup; only #printArea prints (Bootstrap's d-print-* classes).
export function slip(pass, { name = slipSettings.name, rates = slipSettings.rates } = {}) {
  const line = (label, value) => h('div', { class: 'col-6 mb-2' }, h('div', { class: 'text-secondary small' }, label), h('div', { class: 'fw-bold' }, value || '–'));
  const diff = pass.kanta_kg !== '' && pass.kanta_kg != null ? Calc.round2(Number(pass.kanta_kg) - pass.kg) : null;
  const cols = ['#', 'Item', 'Bags', 'Filling kg', 'Weight kg', ...(rates ? ['Rate ₹/bag', 'Amount ₹'] : [])];
  return h('div', { class: 'card', 'data-testid': 'slip' }, h('div', { class: 'card-body' },
    h('div', { class: 'd-flex align-items-start mb-3' },
      h('div', {}, name && h('h2', { class: 'mb-0' }, name), h('div', { class: 'h3 mb-0 text-uppercase' }, 'Gate pass')),
      h('div', { class: 'ms-auto text-end' }, h('div', { class: 'h2 mb-0', 'data-testid': 'slip-no' }, 'No. ' + pass.pass_no), h('div', {}, dayLabel(pass.date)))),
    h('div', { class: 'row border-top border-bottom pt-2 mb-3' },
      line('Party', pass.party), line('Vehicle no.', pass.vehicle), line('Driver', pass.driver), line('Broker', pass.broker),
      line('Order no.', pass.order_no), line('Invoice no.', pass.invoice_no)),
    h('table', { class: 'table table-sm table-bordered mb-3' },
      h('thead', {}, h('tr', {}, cols.map((c, i) => h('th', { class: i >= 2 ? 'text-end' : '' }, c)))),
      h('tbody', {}, pass.items.map((r, i) => h('tr', {},
        h('td', {}, String(i + 1)), h('td', {}, r.product), h('td', { class: 'text-end' }, fmt(r.bags)), h('td', { class: 'text-end' }, fmt(r.filling_kg)),
        h('td', { class: 'text-end' }, fmt(r.weight_kg)),
        rates && h('td', { class: 'text-end' }, r.rate_per_bag === '' ? '–' : rs(r.rate_per_bag)),
        rates && h('td', { class: 'text-end' }, r.amount === '' ? '–' : rs(r.amount)))),
      h('tr', { class: 'fw-bold' }, h('td', {}), h('td', {}, 'Total'), h('td', { class: 'text-end' }, fmt(pass.bags)), h('td', {}),
        h('td', { class: 'text-end' }, fmt(pass.kg)), rates && h('td', {}), rates && h('td', { class: 'text-end' }, rs(pass.amount))))),
    h('div', { class: 'row mb-3' },
      line('Kanta weight', pass.kanta_kg === '' ? '' : kg(pass.kanta_kg)),
      line('Kanta − gate pass weight', diff == null ? '' : (diff > 0 ? '+' : '') + kg(diff))),
    pass.note && h('p', {}, h('span', { class: 'text-secondary' }, 'Note: '), pass.note),
    h('div', { class: 'row text-center mt-5 pt-4' },
      ['Prepared by', 'Gate / security', 'Driver'].map((s) => h('div', { class: 'col-4' }, h('div', { class: 'border-top pt-1 text-secondary small' }, s))))));
}

export function printPass(pass) {
  $('printArea').replaceChildren(slip(pass));
  document.querySelector('.page').classList.add('d-print-none');
  const done = () => { document.querySelector('.page').classList.remove('d-print-none'); };
  addEventListener('afterprint', done, { once: true });
  window.print();
}

// ---------- the form ----------
function makeField(name, label, { required, type = 'text', col, list } = {}) {
  const id = 'gp-' + name;
  const input = h('input', { class: 'form-control', id, name, type, autocomplete: 'off', list: list ? 'gp-list-' + list : null, inputmode: ['pass_no', 'kanta_kg'].includes(name) ? 'decimal' : null });
  const fb = h('div', { class: 'invalid-feedback' });
  const hint = h('small', { class: 'form-hint', hidden: true });
  return { input, fb, hint, el: h('div', { class: col + ' mb-3' }, h('label', { class: 'form-label' + (required ? ' required' : ''), for: id }, label), input, fb, hint) };
}

/**
 * ctx: { rows() -> all saved rows, onSaved(), onDelete(pass), onPrint(pass) }.
 * Returns { el, refresh(), edit(pass), stopEditing(), editing }.
 */
export function createGatePassPage(ctx) {
  const fields = Object.fromEntries(HEAD.map(([n, l, o]) => [n, makeField(n, l, o)]));
  const lists = Object.fromEntries(LISTS.map((l) => [l, h('datalist', { id: 'gp-list-' + l })]));
  let editing = null, showErrors = false, saving = false, lines = [];

  const itemsBody = h('tbody');
  const itemsErr = h('div', { class: 'text-danger mb-2', role: 'alert', hidden: true });
  const totalsEl = h('div', { class: 'datagrid', 'data-testid': 'gp-totals' });
  const tItem = (title, id) => { const v = h('div', { class: 'datagrid-content fw-bold', 'data-testid': id }); totalsEl.append(h('div', { class: 'datagrid-item' }, h('div', { class: 'datagrid-title' }, title), v)); return v; };
  const tBags = tItem('Bags', 'gp-total-bags'), tKg = tItem('Weight', 'gp-total-kg'), tAmt = tItem('Amount', 'gp-total-amount'), tKanta = tItem('Kanta − gate pass weight', 'gp-kanta-diff');
  const warn = h('div', { class: 'alert alert-warning', role: 'status', hidden: true });
  const banner = h('div', { class: 'alert alert-info', 'data-testid': 'gp-editing-banner', hidden: true });
  const title = h('h3', { class: 'card-title' });
  const saveText = h('span', {}, 'Save gate pass');
  const saveBtn = h('button', { type: 'submit', class: 'btn btn-primary' }, icon('device-floppy'), saveText);
  const cancelBtn = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => stopEditing() }, 'Cancel');
  const addBtn = h('button', { type: 'button', class: 'btn', onclick: () => { addLine(); render(); lines.at(-1).product.focus(); } }, icon('plus'), 'Add item');

  const form = h('form', { novalidate: true, 'aria-label': 'Gate pass' },
    banner,
    h('div', { class: 'row' }, HEAD.slice(0, 9).map(([n]) => fields[n].el)),
    h('h4', { class: 'mb-2' }, 'Items'),
    h('div', { class: 'table-responsive mb-2' }, h('table', { class: 'table table-sm table-vcenter mb-0', 'data-testid': 'gp-items' },
      h('thead', {}, h('tr', {}, ['Item', 'Bags', 'Filling (kg per bag)', 'Rate (₹ per bag, optional)', 'Weight', 'Amount', ''].map((c, i) => h('th', { class: i >= 4 && i < 6 ? 'text-end' : '' }, c)))),
      itemsBody)),
    itemsErr,
    h('div', { class: 'mb-3' }, addBtn),
    h('div', { class: 'card card-sm mb-3' }, h('div', { class: 'card-body' }, totalsEl)),
    warn,
    h('div', { class: 'row' }, fields.note.el),
    h('div', { class: 'd-flex justify-content-end gap-2' }, cancelBtn, saveBtn),
    ...Object.values(lists));
  enterToNext(form);

  function addLine(v = {}) {
    const mk = (name, extra = {}) => h('input', { class: 'form-control', name, autocomplete: 'off', 'aria-label': extra.label, inputmode: name === 'product' ? null : 'decimal', list: extra.list, value: v[name] ?? extra.value ?? '' });
    const l = {
      product: mk('product', { label: 'Item', list: 'gp-list-product' }),
      bags: mk('bags', { label: 'Bags' }),
      filling_kg: mk('filling_kg', { label: 'Filling (kg per bag)', value: DEFAULT_FILLING }),
      rate_per_bag: mk('rate_per_bag', { label: 'Rate (₹ per bag)' }),
      weight: h('td', { class: 'text-end text-nowrap' }), amount: h('td', { class: 'text-end text-nowrap' }),
    };
    l.fbs = Object.fromEntries(['product', 'bags', 'filling_kg', 'rate_per_bag'].map((k) => [k, h('div', { class: 'invalid-feedback' })]));
    const remove = h('button', { type: 'button', class: 'btn btn-icon btn-ghost-danger', 'aria-label': 'Remove item', title: 'Remove this item', onclick: () => {
      lines = lines.filter((x) => x !== l); l.tr.remove(); if (!lines.length) addLine(); render();
    } }, icon('x'));
    l.tr = h('tr', {}, ...['product', 'bags', 'filling_kg', 'rate_per_bag'].map((k) => h('td', {}, l[k], l.fbs[k])), l.weight, l.amount, h('td', {}, remove));
    lines.push(l);
    itemsBody.append(l.tr);
  }

  const values = () => ({
    ...Object.fromEntries(HEAD.map(([n]) => [n, clean(n, fields[n].input.value)])),
    items: lines.map((l) => ({ product: l.product.value, bags: clean('bags', l.bags.value), filling_kg: clean('filling_kg', l.filling_kg.value), rate_per_bag: clean('rate_per_bag', l.rate_per_bag.value) })),
  });
  const check = () => Calc.buildGatePass(values(), ctx.rows(), editing && editing.pass_no);

  function render() {
    const c = check();
    const err = (k) => (showErrors ? c.errors[k] : null);
    for (const [n, f] of Object.entries(fields)) { const e = err(n); f.input.classList.toggle('is-invalid', !!e); f.fb.textContent = e || ''; }
    lines.forEach((l, i) => {
      for (const k of Object.keys(l.fbs)) { const e = err(`items.${i}.${k}`); l[k].classList.toggle('is-invalid', !!e); l.fbs[k].textContent = e || ''; }
      const bags = Number(clean('bags', l.bags.value)) || 0, fill = Number(clean('filling_kg', l.filling_kg.value)) || 0, rate = clean('rate_per_bag', l.rate_per_bag.value);
      l.weight.textContent = bags && fill ? kg(Calc.round2(bags * fill)) : '–';
      l.amount.textContent = bags && rate !== '' && Number(rate) >= 0 ? rs(Calc.round2(bags * Number(rate))) : '–';
    });
    const ie = err('items');
    itemsErr.hidden = !ie; itemsErr.textContent = ie || '';
    tBags.textContent = fmt(c.totals.bags); tKg.textContent = kg(c.totals.kg); tAmt.textContent = rs(c.totals.amount);
    const kanta = clean('kanta_kg', fields.kanta_kg.input.value);
    const d = kanta === '' || !Number.isFinite(Number(kanta)) ? null : Calc.round2(Number(kanta) - c.totals.kg);
    tKanta.textContent = d == null ? '–' : (d > 0 ? '+' : '') + kg(d);
    warn.hidden = !c.warnings.length;
    warn.replaceChildren(h('h4', { class: 'alert-title' }, 'Check the stock'), ...c.warnings.map((w) => h('div', {}, w)), h('div', {}, 'You can still save (for example stock from before you used this app: add it under Entries > Product stock).'));
    return c;
  }

  // Clear the form (keepDate: after a save the same date stays) or, with a pass, prefill it for editing.
  let suggested = ''; // the number this form filled in itself
  function load(pass, keepDate = false) {
    const date = (keepDate && fields.date.input.value) || today();
    editing = pass || null;
    showErrors = false;
    const v = pass ? Calc.passInput(pass) : { date, pass_no: (suggested = String(Calc.nextPassNo(ctx.rows()))), items: [{}] };
    for (const [n, f] of Object.entries(fields)) f.input.value = v[n] ?? '';
    lines = []; itemsBody.replaceChildren();
    (v.items.length ? v.items : [{}]).forEach((it) => addLine(it));
    fields.date.input.disabled = !!pass;
    fields.date.hint.hidden = !pass;
    fields.date.hint.textContent = 'The date of a saved gate pass cannot be changed';
    cancelBtn.hidden = !pass;
    saveText.textContent = pass ? 'Save changes' : 'Save gate pass';
    title.textContent = pass ? `Gate pass ${pass.pass_no}` : 'New gate pass';
    banner.hidden = !pass;
    if (pass) {
      banner.replaceChildren(h('div', { class: 'd-flex align-items-center gap-3' }, h('div', {}, icon('pencil', 'alert-icon')),
        h('div', {}, h('h4', { class: 'alert-title' }, `Editing gate pass ${pass.pass_no} from ${pass.date}`), h('div', { class: 'text-secondary' }, 'Change what is wrong and press Save changes. The date stays the same.')),
        h('button', { type: 'button', class: 'btn ms-auto', onclick: () => stopEditing() }, 'Cancel')));
    }
    render();
  }

  // Before -> after of an edited pass: the pass's own fields, then each item line.
  function passChanges(old, rows) {
    const head = ['pass_no', 'party', 'order_no', 'invoice_no', 'vehicle', 'driver', 'broker', 'kanta_kg', 'note'];
    const out = Calc.changedFields(old.items[0], rows[0]).filter((c) => head.includes(c.col)).map((c) => (c.col === 'party' ? { ...c, label: 'Party' } : c));
    const itemCols = ['product', 'bags', 'filling_kg', 'rate_per_bag'];
    const desc = (r) => (r ? `${r.product}, ${r.bags} bags × ${r.filling_kg} kg${r.rate_per_bag !== '' ? `, ₹${r.rate_per_bag}/bag` : ''}` : '');
    for (let i = 0; i < Math.max(old.items.length, rows.length); i++) {
      const a = old.items[i], b = rows[i];
      if (!a || !b) { out.push({ label: `Item ${i + 1}`, before: desc(a), after: desc(b) }); continue; }
      for (const c of Calc.changedFields(a, b).filter((x) => itemCols.includes(x.col))) out.push({ ...c, label: `Item ${i + 1}: ${c.label === 'Product' ? 'Item' : c.label}` });
    }
    return out;
  }

  form.addEventListener('input', render);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saving) return;
    const c = render();
    if (c.error) {
      showErrors = true;
      render();
      const bad = form.querySelector('.is-invalid');
      if (bad) bad.focus();
      return;
    }
    const input = values();
    if (!editing) { await save(input); return; }
    const changes = passChanges(editing, c.rows);
    if (!changes.length) { toast({ kind: 'info', title: 'Nothing changed', message: 'The gate pass is the same as before.' }); stopEditing(); return; }
    const yes = await confirmModal({
      title: 'Save these changes?',
      body: [h('div', {}, `Gate pass ${editing.pass_no} from ${editing.date}. Check each change before you save.`), changeTable(changes)],
      ok: 'Yes, save changes', cancel: 'Go back',
    });
    if (yes) await save(input);
  });

  async function save(input) {
    const was = editing;
    saving = true;
    saveBtn.classList.add('btn-loading');
    hideToast('save-failed');
    try {
      const res = await api.saveGatePass(input, was ? { date: was.date, pass_no: was.pass_no } : undefined);
      if (!res.ok) {
        toast({ kind: 'danger', id: 'save-failed', title: 'Not saved', message: res.error, sticky: true, actions: [{ label: 'Try again', onClick: () => save(input) }] });
        return;
      }
      const pass = Calc.gatePasses(res.rows)[0];
      toast({ kind: 'success', title: was ? 'Changes saved' : 'Saved', message: `Gate pass ${pass.pass_no}: ${pass.party}, ${fmt(pass.bags)} bags, ${kg(pass.kg)}`, actions: [{ label: 'Print', onClick: () => ctx.onPrint(pass) }] });
      if (res.warning) toast({ kind: 'warning', title: 'Note', message: res.warning, sticky: true });
      editing = null;
      await ctx.onSaved();
      load(null, !was);
      fields.party.input.focus();
    } finally {
      saving = false;
      saveBtn.classList.remove('btn-loading');
    }
  }

  // The passes of this month and last month.
  const listBody = h('div');
  const formCard = h('div', { class: 'card mb-3' }, h('div', { class: 'card-header' }, title), h('div', { class: 'card-body' }, form));
  const listCard = h('div', { class: 'card' }, h('div', { class: 'card-header' }, h('h3', { class: 'card-title' }, 'Gate passes this month and last month')), listBody);
  const el = h('div', {}, formCard, listCard);

  function renderList() {
    const t = today(), m = Calc.monthOf(t), pm = Calc.prevMonth(m);
    const passes = Calc.gatePasses(ctx.rows().filter((r) => r.date.startsWith(m) || r.date.startsWith(pm)));
    if (!passes.length) { listBody.replaceChildren(h('div', { class: 'card-body text-secondary' }, 'No gate passes yet. Saved passes show here, with Print, Edit and Delete.')); return; }
    const num = (v, f = fmt) => h('td', { class: 'text-end text-nowrap' }, f(v));
    listBody.replaceChildren(h('div', { class: 'table-responsive' }, h('table', { class: 'table table-vcenter card-table', 'data-testid': 'gp-list' },
      h('thead', {}, h('tr', {}, ['No.', 'Date', 'Party', 'Vehicle', 'Items', 'Bags', 'Weight', 'Amount', ''].map((c, i) => h('th', { class: i >= 5 && i < 8 ? 'text-end' : '' }, c)))),
      h('tbody', {}, passes.map((p) => h('tr', { 'data-pass': p.pass_no },
        h('td', { class: 'fw-bold' }, p.pass_no), h('td', { class: 'text-nowrap' }, dayLabel(p.date)), h('td', {}, p.party), h('td', {}, p.vehicle || '–'),
        h('td', {}, p.items.map((r) => `${r.product} ${fmt(r.bags)}`).join(', ')),
        num(p.bags), num(p.kg, kg), num(p.amount, rs),
        h('td', { class: 'text-end text-nowrap' },
          h('button', { type: 'button', class: 'btn btn-sm', onclick: () => ctx.onPrint(p) }, icon('printer'), 'Print'), ' ',
          h('button', { type: 'button', class: 'btn btn-sm btn-icon btn-ghost-primary', 'aria-label': 'Edit gate pass', title: 'Edit this gate pass', onclick: () => edit(p) }, icon('pencil')),
          h('button', { type: 'button', class: 'btn btn-sm btn-icon btn-ghost-danger', 'aria-label': 'Delete gate pass', title: 'Delete this gate pass', onclick: () => ctx.onDelete(p) }, icon('trash')))))))));
  }

  function refresh() {
    const rows = ctx.rows();
    for (const l of LISTS) lists[l].replaceChildren(...suggestions(rows, l).map((v) => h('option', { value: v })));
    if (!editing && !saving) {
      // Keep a number the user typed; move the suggested one on when the data changed (a folder opened) or it is taken now.
      const v = fields.pass_no.input.value;
      const taken = rows.some((r) => r.type === 'GATE_PASS' && r.pass_no === v);
      if (!v || taken || v === suggested) fields.pass_no.input.value = suggested = String(Calc.nextPassNo(rows));
    }
    render();
    renderList();
  }
  function edit(pass) {
    load(pass);
    formCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    fields.pass_no.input.focus();
  }
  function stopEditing() { if (editing) { load(null); } }

  load(null);
  return { el, refresh, edit, stopEditing, get editing() { return editing; } };
}
