// Small DOM helpers on stock Tabler markup: elements, icons, messages (toasts) and the confirm box.
export const $ = (id) => document.getElementById(id);

export function h(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
export const icon = (name, cls = '') => h('i', { class: `ti ti-${name} icon ${cls}`.trim() });

// ---------- messages, bottom right ----------
const KINDS = {
  success: ['circle-check', 'text-success'],
  danger: ['alert-circle', 'text-danger'],
  warning: ['alert-triangle', 'text-warning'],
  info: ['info-circle', 'text-secondary'],
};
/**
 * Show a message. sticky: stays until closed (errors). id: a message with the same id replaces it.
 * actions: [{ label, onClick }]: buttons under the message (e.g. Try again).
 */
export function toast({ kind = 'info', title, message = '', sticky = false, id, actions = [] }) {
  if (id) hideToast(id);
  const [ic, color] = KINDS[kind];
  const close = () => el.remove();
  const el = h('div', { class: 'toast show', role: kind === 'danger' ? 'alert' : 'status', 'aria-live': 'polite', 'data-toast': id || '', 'data-kind': kind },
    h('div', { class: 'toast-header' }, icon(ic, `${color} me-2`), h('strong', { class: 'me-auto' }, title),
      h('button', { type: 'button', class: 'btn-close', 'aria-label': 'Close', onclick: close })),
    (message || actions.length > 0) && h('div', { class: 'toast-body' }, message,
      actions.length > 0 && h('div', { class: 'btn-list mt-2' }, actions.map((a) => h('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: () => { close(); a.onClick(); } }, a.label)))));
  $('toasts').append(el);
  if (!sticky) setTimeout(close, 5000);
  return el;
}
export const hideToast = (id) => document.querySelectorAll(`#toasts [data-toast="${id}"]`).forEach((t) => t.remove());

// ---------- confirm box (Tabler modal) ----------
/** Resolves true when OK is pressed, false when it is closed any other way. */
export function confirmModal({ title, body, ok, cancel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    $('confirmTitle').textContent = title;
    $('confirmBody').replaceChildren(...[body].flat());
    $('confirmStatus').className = 'modal-status ' + (danger ? 'bg-danger' : 'bg-primary');
    $('confirmCancel').textContent = cancel;
    $('confirmOk').className = 'btn ms-auto ' + (danger ? 'btn-danger' : 'btn-primary');
    $('confirmOk').textContent = ok;
    const m = tabler.Modal.getOrCreateInstance($('confirmModal'));
    $('confirmOk').onclick = () => { answer = true; m.hide(); };
    $('confirmModal').addEventListener('hidden.bs.modal', () => resolve(answer), { once: true });
    m.show();
  });
}

// "What will change" in an edit: one row per field, before -> after.
export function changeTable(changes) {
  return h('table', { class: 'table table-sm table-vcenter mt-3 mb-0', 'data-testid': 'change-list' },
    h('thead', {}, h('tr', {}, h('th', {}, 'What'), h('th', {}, 'Before'), h('th', {}, 'After'))),
    h('tbody', {}, changes.map((c) => h('tr', {},
      h('td', {}, c.label),
      h('td', { class: 'text-secondary text-decoration-line-through' }, c.before || '–'),
      h('td', { class: 'fw-bold' }, c.after || '–')))));
}
