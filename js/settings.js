// The Settings page: the data folder (Change folder), products and bag sizes, the Choker % limit, the printed gate
// pass, the backups (Restore) and the change log (Put back). The mill's settings live in the data folder
// (settings.json, D-060); every change and restore backs the file up first and can be undone, so nothing here loses data.
import Calc from './calc.js';
import * as Config from './config.js';
import { api } from './api.js';
import { $, h, icon, toast, hideToast, confirmModal } from './ui.js';
import { fmt, when } from './format.js';

const ACTION = { add: 'Added', edit: 'Edited', delete: 'Deleted', undo: 'Undo', restore: 'Restored' };
const LOG_PAGE = 100;
let logShown = LOG_PAGE, settingsSeq = 0;

async function changeFolder(refresh) {
  const res = await api.openFolder();
  if (res.canceled) return;
  if (res.ok) toast({ kind: 'success', title: 'Folder changed', message: `Now using the folder "${res.dataDir}". ${res.copied} month file(s) copied there.` });
  else toast({ kind: 'danger', title: 'Folder not changed', message: res.error, sticky: true });
  await refresh();
}

// Save changed settings into the folder. A failed save offers Try again; a saved one can be undone.
async function saveSettings(next, label, message, refresh) {
  const run = async () => {
    hideToast('settings-failed');
    const res = await api.saveSettings(next, label);
    if (!res.ok) { toast({ kind: 'danger', id: 'settings-failed', title: 'Not saved', message: res.error, sticky: true, actions: [{ label: 'Try again', onClick: run }] }); return; }
    if (res.warning) toast({ kind: 'warning', title: 'Note', message: res.warning, sticky: true });
    toast(res.settings ? { kind: 'success', title: 'Settings saved', message: `${message} Press Undo at the top to go back.` } : { kind: 'info', title: 'Nothing changed', message: 'The settings are the same as before.' });
    await refresh();
  };
  await run();
}

// Products and bag sizes (D-061): each product's sizes, with Remove (asks first) and Add. New sizes apply from the
// next entry; saved hours keep their own sizes, so removing one here never changes saved data.
function sizesCard(cardOf, state, refresh) {
  const s = Config.settings();
  const rows = Calc.ACTIVE.map((p) => {
    const sizes = s.bag_sizes[Calc.keyOf(p)];
    const input = h('input', { class: 'form-control', inputmode: 'decimal', autocomplete: 'off', placeholder: 'kg', size: 5, 'aria-label': `New bag size for ${p.label} (kg)` });
    const fb = h('div', { class: 'invalid-feedback' });
    const add = async () => {
      const v = String(input.value).replace(/[,\s]/g, '');
      const err = Config.sizeError(p, v, s);
      input.classList.toggle('is-invalid', !!err); fb.textContent = err || '';
      if (err) { input.focus(); return; }
      await saveSettings(Config.withSize(s, p, v), `add ${p.label} ${Number(v)} kg bags`, `${p.label} now has ${Number(v)} kg bags, from the next entry.`, refresh);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    const remove = async (size) => {
      const yes = await confirmModal({
        title: `Remove ${fmt(size)} kg from ${p.label}?`,
        body: [h('div', {}, `New entries will no longer offer ${fmt(size)} kg bags for ${p.label}.`),
          h('div', { class: 'mt-2' }, `Nothing saved is changed or deleted: hours and stock that have ${fmt(size)} kg bags keep them, and still show and edit with them. You can add the size back at any time, or press Undo.`)],
        ok: 'Remove size', cancel: 'Keep it', danger: true,
      });
      if (yes) await saveSettings(Config.withoutSize(s, p, size), `remove ${p.label} ${size} kg bags`, `${p.label} ${fmt(size)} kg is no longer offered for new entries.`, refresh);
    };
    return h('tr', { 'data-product': p.label },
      h('td', { class: 'fw-bold text-nowrap' }, p.label),
      h('td', {}, sizes.length ? h('div', { class: 'd-flex flex-wrap gap-2' }, sizes.map((size) => h('span', { class: 'badge bg-secondary-lt fs-5 d-inline-flex align-items-center', 'data-size': size },
        `${fmt(size)} kg`, h('button', { type: 'button', class: 'btn-close ms-2', 'aria-label': `Remove ${fmt(size)} kg from ${p.label}`, title: 'Remove this size', onclick: () => remove(size) }))))
        : h('span', { class: 'text-secondary' }, 'No sizes: this product is not offered in Production until you add one.')),
      h('td', { class: 'w-1' }, h('div', { class: 'input-group input-group-sm flex-nowrap has-validation' }, input,
        h('span', { class: 'input-group-text' }, 'kg'), h('button', { type: 'button', class: 'btn', onclick: add }, icon('plus'), 'Add'), fb)));
  });
  return cardOf('packages', 'Products and bag sizes', 'The bag sizes (kg) each product is packed in, as the Production and Product stock forms show them. A new size is offered from the next entry. Saved hours keep the sizes they were saved with: removing a size never changes or deletes saved data. Kept in the data folder (settings.json), with a backup and Undo.',
    !state.settingsSaved && h('div', { class: 'card-body border-bottom py-2 text-secondary small', 'data-testid': 'settings-defaults' }, icon('info-circle'),
      ' This folder has no settings.json yet. These are the defaults (the sizes your saved entries use, else 50 and 25 kg); the file is written with your first change.'),
    h('div', { class: 'table-responsive' }, h('table', { class: 'table table-vcenter card-table', 'data-testid': 'bag-sizes' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Product'), h('th', {}, 'Bag sizes'), h('th', {}, 'Add a size'))), h('tbody', {}, rows))));
}

// The Choker % limit (D-059) and the printed gate pass (D-062): typed, then Save.
function checksCard(cardOf, refresh) {
  const s = Config.settings();
  const limit = h('input', { class: 'form-control', id: 'chokerLimit', inputmode: 'decimal', value: String(s.choker_limit_pct), autocomplete: 'off' });
  const fb = h('div', { class: 'invalid-feedback' });
  const save = async () => {
    const v = Number(String(limit.value).trim());
    const bad = !Number.isFinite(v) || v <= 0 || v > 100;
    limit.classList.toggle('is-invalid', bad); fb.textContent = bad ? 'Type a % from 1 to 100.' : '';
    if (!bad) await saveSettings({ ...s, choker_limit_pct: v }, `Choker limit ${v}%`, `An hour or day with Choker at or over ${fmt(v)}% now shows in red.`, refresh);
  };
  return cardOf('alert-triangle', 'Production checks', 'Choker Mota + Choker Fine as a share of all products packed. An hour or a day at or over this limit shows in red in the tables and the Production form.',
    h('div', { class: 'card-body' }, h('div', { class: 'row g-2 align-items-end' },
      h('div', { class: 'col-auto' }, h('label', { class: 'form-label', for: 'chokerLimit' }, 'Choker % limit'),
        h('div', { class: 'input-group has-validation' }, limit, h('span', { class: 'input-group-text' }, '%'), fb)),
      h('div', { class: 'col-auto' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: save }, icon('device-floppy'), 'Save limit')))));
}

function slipCard(cardOf, refresh) {
  const s = Config.settings();
  const nameInput = h('input', { class: 'form-control', id: 'slipName', value: s.mill_name, placeholder: 'e.g. Shree Example Flour Mill' });
  const ratesBox = h('input', { class: 'form-check-input', type: 'checkbox', id: 'slipRates' });
  ratesBox.checked = s.print_rates;
  const save = () => saveSettings({ ...s, mill_name: nameInput.value.trim(), print_rates: ratesBox.checked }, 'printed gate pass', 'The printed gate pass is updated.', refresh);
  return cardOf('printer', 'Printed gate pass', 'What the gate pass slip shows when you press Print. Kept in the data folder (settings.json).',
    h('div', { class: 'card-body' },
      h('div', { class: 'mb-3' }, h('label', { class: 'form-label', for: 'slipName' }, 'Mill name (printed at the top)'), nameInput),
      h('label', { class: 'form-check' }, ratesBox, h('span', { class: 'form-check-label' }, 'Print rates and amounts on the gate pass')),
      h('div', { class: 'mt-3' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: save }, icon('device-floppy'), 'Save printed gate pass'))));
}

async function restore(b, refresh) {
  const yes = await confirmModal({
    title: b.settings ? 'Put back the settings?' : `Put back ${b.month}?`,
    body: b.settings
      ? `The settings (bag sizes, Choker limit, printed gate pass) will be as they were on ${when(b.time)} (${b.label.toLowerCase()}). The settings as they are now are backed up first, and you can press Undo afterwards. Saved entries are not changed.`
      : `The month ${b.month} will be as it was on ${when(b.time)} (${b.label.toLowerCase()}, ${b.rows} entries). The month as it is now is backed up first, and you can press Undo afterwards.`,
    ok: 'Yes, put it back', cancel: 'Keep it as it is',
  });
  if (!yes) return;
  const res = await api.restoreBackup(b.name);
  if (res.ok) toast({ kind: 'success', title: 'Restored', message: `${b.settings ? 'The settings are' : b.month + ' is'} back as it was on ${when(b.time)}.` });
  else toast({ kind: 'danger', title: 'Not restored', message: res.error, sticky: true });
  await refresh();
}

// state: { dataDir }; refresh() reloads the data after a change.
export async function renderSettings(state, refresh) {
  const seq = ++settingsSeq;
  const [b, l] = await Promise.all([api.listBackups(), api.readLog()]);
  if (seq !== settingsSeq) return; // a newer render started
  const backups = b.ok ? b.backups : [], log = l.ok ? l.log : [];
  const error = !b.ok || !l.ok ? (b.ok ? l : b).error : null;
  const byName = new Map(backups.map((x) => [x.name, x]));
  const cardOf = (ic, title, sub, ...body) => h('div', { class: 'card mb-3' },
    h('div', { class: 'card-header' }, h('div', {}, h('h3', { class: 'card-title' }, icon(ic, 'me-2 text-secondary'), title), h('p', { class: 'card-subtitle' }, sub))), ...body);

  const folder = cardOf('folder', 'Data folder', 'Your register is kept in this folder on this computer: one CSV file per month (they open in Excel), a backups folder and log.csv (the change log). Nothing is sent to the internet.',
    h('div', { class: 'card-body' },
      error && h('div', { class: 'alert alert-danger', role: 'alert' }, error),
      h('div', { class: 'mb-3' }, h('span', { class: 'badge bg-blue-lt fs-4', 'data-testid': 'data-dir' }, icon('folder', 'me-1'), state.dataDir)),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: () => changeFolder(refresh) }, icon('folder-symlink'), 'Change folder'),
      h('div', { class: 'form-hint mt-2' }, api.isSample
        ? 'This is the made-up sample data, kept in this browser only. Change folder opens a real folder; the sample is not copied into it.'
        : 'Pick another folder (for example a USB drive or a OneDrive folder). Month files are copied there; files already there are never overwritten.')));

  const backupsCard = cardOf('restore', 'Backups', 'Before every change, the month file (or settings.json) is copied into the backups folder. The newest 30 are kept. Restore puts it back as it was.',
    !backups.length ? h('div', { class: 'card-body text-secondary' }, 'No backups yet. One is made with your first entry.') : h('div', { class: 'table-responsive' },
      h('table', { class: 'table table-vcenter card-table', 'data-testid': 'backups' },
        h('thead', {}, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'Month'), h('th', {}, 'Made'), h('th', { class: 'text-end' }, 'Entries'), h('th', { class: 'w-1' }))),
        h('tbody', {}, backups.map((x) => h('tr', {},
          h('td', {}, when(x.time)), h('td', {}, x.settings ? 'Settings' : x.month), h('td', {}, x.label), h('td', { class: 'text-end' }, x.rows == null ? '–' : String(x.rows)),
          h('td', {}, h('button', { type: 'button', class: 'btn btn-sm', onclick: () => restore(x, refresh) }, icon('restore'), 'Restore'))))))));

  const logCard = cardOf('history', 'Change log', 'Every add, edit, delete, undo and restore, newest first. If something looks wrong, find the change here and press Put back to undo it from its backup.',
    !log.length ? h('div', { class: 'card-body text-secondary' }, 'No changes yet.') : h('div', { class: 'table-responsive' },
      h('table', { class: 'table table-vcenter card-table', 'data-testid': 'change-log' },
        h('thead', {}, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'Action'), h('th', {}, 'Entry'), h('th', {}, 'What changed'), h('th', { class: 'w-1' }))),
        h('tbody', {}, log.slice(0, logShown).map((x) => {
          const bk = byName.get(x.backup);
          return h('tr', {},
            h('td', { class: 'text-nowrap' }, when(x.time)),
            h('td', {}, h('span', { class: 'badge bg-secondary-lt' }, ACTION[x.action] || x.action)),
            h('td', { class: 'text-nowrap' }, [x.entry_date, x.type].filter(Boolean).join(' · ')),
            h('td', {}, h('div', {}, x.what),
              x.action !== 'add' && x.before && x.what !== 'Entry deleted' && h('div', { class: 'small text-secondary' }, 'Before: ' + x.before),
              x.what === 'Entry deleted' && h('div', { class: 'small text-secondary' }, x.before),
              x.what === 'Entry added' && h('div', { class: 'small text-secondary' }, x.after)),
            h('td', { class: 'text-end' }, bk ? h('button', { type: 'button', class: 'btn btn-sm', onclick: () => restore(bk, refresh) }, icon('arrow-back-up'), 'Put back')
              : h('span', { class: 'small text-secondary text-nowrap' }, 'backup removed')));
        })))),
    log.length > logShown && h('div', { class: 'card-footer' }, h('button', { type: 'button', class: 'btn', onclick: () => { logShown += LOG_PAGE; renderSettings(state, refresh); } }, 'Show older changes')));

  $('page-settings').replaceChildren(folder, sizesCard(cardOf, state, refresh), checksCard(cardOf, refresh), slipCard(cardOf, refresh), backupsCard, logCard);
}
