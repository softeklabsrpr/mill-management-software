// The Settings page: the data folder (Change folder), the printed gate pass, the backups (Restore) and the change log
// (Put back). Every restore backs up the month first and can be undone, so nothing here loses data.
import { api } from './api.js';
import { $, h, icon, toast, confirmModal } from './ui.js';
import { when } from './format.js';
import { slipSettings } from './gatepass.js';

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

async function restore(b, refresh) {
  const yes = await confirmModal({
    title: `Put back ${b.month}?`,
    body: `The month ${b.month} will be as it was on ${when(b.time)} (${b.label.toLowerCase()}, ${b.rows} entries). The month as it is now is backed up first, and you can press Undo afterwards.`,
    ok: 'Yes, put it back', cancel: 'Keep it as it is',
  });
  if (!yes) return;
  const res = await api.restoreBackup(b.name);
  if (res.ok) toast({ kind: 'success', title: 'Restored', message: `${b.month} is back as it was on ${when(b.time)}.` });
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

  const backupsCard = cardOf('restore', 'Backups', 'Before every change, the month file is copied into the backups folder. The newest 30 are kept. Restore puts a month back as it was.',
    !backups.length ? h('div', { class: 'card-body text-secondary' }, 'No backups yet. One is made with your first entry.') : h('div', { class: 'table-responsive' },
      h('table', { class: 'table table-vcenter card-table', 'data-testid': 'backups' },
        h('thead', {}, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'Month'), h('th', {}, 'Made'), h('th', { class: 'text-end' }, 'Entries'), h('th', { class: 'w-1' }))),
        h('tbody', {}, backups.map((x) => h('tr', {},
          h('td', {}, when(x.time)), h('td', {}, x.month), h('td', {}, x.label), h('td', { class: 'text-end' }, String(x.rows)),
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
            h('td', { class: 'text-nowrap' }, `${x.entry_date}${x.type ? ' · ' + x.type : ''}`),
            h('td', {}, h('div', {}, x.what),
              x.action !== 'add' && x.before && x.what !== 'Entry deleted' && h('div', { class: 'small text-secondary' }, 'Before: ' + x.before),
              x.what === 'Entry deleted' && h('div', { class: 'small text-secondary' }, x.before),
              x.what === 'Entry added' && h('div', { class: 'small text-secondary' }, x.after)),
            h('td', { class: 'text-end' }, bk ? h('button', { type: 'button', class: 'btn btn-sm', onclick: () => restore(bk, refresh) }, icon('arrow-back-up'), 'Put back')
              : h('span', { class: 'small text-secondary text-nowrap' }, 'backup removed')));
        })))),
    log.length > logShown && h('div', { class: 'card-footer' }, h('button', { type: 'button', class: 'btn', onclick: () => { logShown += LOG_PAGE; renderSettings(state, refresh); } }, 'Show older changes')));

  // The printed gate pass: the mill's name at the top, and whether rates and amounts are printed. Kept in this browser.
  const nameInput = h('input', { class: 'form-control', id: 'slipName', value: slipSettings.name, placeholder: 'e.g. Shree Example Flour Mill', oninput: (e) => { slipSettings.name = e.target.value.trim(); } });
  const ratesBox = h('input', { class: 'form-check-input', type: 'checkbox', id: 'slipRates', onchange: (e) => { slipSettings.rates = e.target.checked; } });
  ratesBox.checked = slipSettings.rates;
  const slipCard = cardOf('printer', 'Printed gate pass', 'What the gate pass slip shows when you press Print. Saved in this browser.',
    h('div', { class: 'card-body' },
      h('div', { class: 'mb-3' }, h('label', { class: 'form-label', for: 'slipName' }, 'Mill name (printed at the top)'), nameInput),
      h('label', { class: 'form-check' }, ratesBox, h('span', { class: 'form-check-label' }, 'Print rates and amounts on the gate pass'))));

  $('page-settings').replaceChildren(folder, slipCard, backupsCard, logCard);
}
