// The interface: stock Tabler markup and components (window.tabler) and AG Grid's default Quartz theme (window.agGrid).
// Rules and sums live in calc.js, the month files in store.js, the folder in api.js (all plain ES modules).
// Pages (horizontal tabs in the top bar): Entries (opens first), History, Settings. Until a folder is open,
// the start screen asks for one (first visit) or for one click to continue.
import Calc from './calc.js';
import { api } from './api.js';
import { $, h, icon, toast, hideToast, confirmModal } from './ui.js';
import { fmt, kg, today, when, monthLabel } from './format.js';
import { summaryCards } from './cards.js';
import { createEntryCard } from './forms.js';
import { createEntriesGrid } from './grid.js';
import { createGatePassPage, printPass, slipSettings } from './gatepass.js';
import { initPWA } from './pwa.js';
import { sampleWanted } from './sample.js';

const PAGES = { entries: 'Entries', gatepass: 'Gate pass', history: 'History', settings: 'Settings' };
const state = { rows: [], months: [], dataDir: '', undo: null, page: 'entries', historyMonth: null };
let entryCard, recentGrid, historyGrid, gatePage;

// ---------- theme: Tabler's data-bs-theme and AG Grid's own data-ag-theme-mode switch together ----------
// Light unless the user picked dark (saved in localStorage); the OS preference is ignored. js/theme.js sets it before first paint.
function setTheme(mode, save) {
  document.documentElement.setAttribute('data-bs-theme', mode);
  document.body.dataset.agThemeMode = mode;
  if (save) localStorage.setItem('mill.theme', mode);
  $('themeBtn').replaceChildren(icon(mode === 'dark' ? 'sun' : 'moon'));
}

// ---------- start screen ----------
async function showStart(status) {
  for (const id of ['pageTabs', 'pageHeader', 'folderBadge', 'undoBtn']) $(id).hidden = true;
  for (const p of document.querySelectorAll('[data-page-pane]')) p.hidden = true;
  $('start').hidden = false;
  $('startError').hidden = true;
  const unsupported = status.state === 'unsupported';
  $('unsupportedAlert').hidden = !unsupported;
  $('startEmpty').hidden = unsupported;
  const prompt = status.state === 'prompt';
  $('resumeGroup').hidden = !prompt;
  $('startText').textContent = prompt
    ? `Last time you used the folder "${status.name}". Press Continue to open it again.`
    : 'Pick an empty folder to start a new register (for example Documents\\Mill data), or the folder that already has your month files (2026-12.csv …). You do this only once; next time it opens with one click.';
  $('openBtn').className = 'btn ' + (prompt ? '' : 'btn-primary btn-lg');
  $('openBtn').replaceChildren(icon('folder-open'), prompt ? 'Choose a different folder' : 'Choose data folder');
  if (prompt) $('resumeBtn').replaceChildren(icon('player-play'), `Continue with ${status.name}`);
}
async function startAction(fn) {
  $('startError').hidden = true;
  const res = await fn();
  if (res.ok) await boot();
  else if (!res.canceled) { $('startError').textContent = res.error; $('startError').hidden = false; }
}

// ---------- data ----------
async function refresh() {
  const d = await api.load();
  Object.assign(state, { rows: d.rows, months: d.months, dataDir: d.dataDir, undo: d.undo || null });
  $('dataError').hidden = !d.error;
  $('dataErrorText').textContent = d.error || '';
  render();
}

async function undo() {
  const res = await api.undo();
  if (res.ok && res.label) toast({ kind: 'info', title: 'Undone', message: `Undid: ${res.label}` });
  else if (!res.ok) toast({ kind: 'danger', title: 'Could not undo', message: res.error, sticky: true });
  entryCard.stopEditing();
  gatePage.stopEditing();
  await refresh();
}

// The saved gate pass a GATE_PASS row belongs to.
const passOf = (r) => Calc.gatePasses(state.rows.filter((x) => x.type === 'GATE_PASS' && x.date === r.date && x.pass_no === r.pass_no))[0];

// Delete a whole gate pass (all its items) after asking first; Try again on failure, Undo afterwards.
async function deletePass(p) {
  const what = `Gate pass ${p.pass_no} · ${p.party} · ${p.items.length} ${p.items.length === 1 ? 'item' : 'items'}, ${fmt(p.bags)} bags, ${kg(p.kg)}`;
  const yes = await confirmModal({
    title: 'Delete this gate pass?',
    body: [h('div', {}, `${p.date} · ${what}`), h('div', { class: 'mt-2' }, 'All its items are deleted. A backup is kept, and you can press Undo afterwards.')],
    ok: 'Delete', cancel: 'Keep it', danger: true,
  });
  if (!yes) return;
  const run = async () => {
    hideToast('delete-failed');
    const res = await api.deleteGatePass(p.date, p.pass_no);
    if (res.ok) toast({ kind: 'info', title: 'Deleted', message: `${p.date} · ${what}. Press Undo at the top to bring it back.` });
    else toast({ kind: 'danger', id: 'delete-failed', title: 'Not deleted', message: res.error, sticky: true, actions: [{ label: 'Try again', onClick: run }] });
    if (gatePage.editing && gatePage.editing.pass_no === p.pass_no && gatePage.editing.date === p.date) gatePage.stopEditing();
    await refresh();
  };
  await run();
}

// Delete one entry after asking first. A failed delete offers Try again; a done one can be undone.
async function deleteEntry(r) {
  if (r.type === 'GATE_PASS') { const p = passOf(r); if (p) await deletePass(p); return; }
  const what = [Calc.typeLabel(r.type), r.bags && fmt(r.bags) + ' bags', r.weight_kg && kg(r.weight_kg)].filter(Boolean).join(', ');
  const yes = await confirmModal({
    title: 'Delete this entry?',
    body: [h('div', {}, `${r.date} · ${what}${r.note ? ` · ${r.note}` : ''}`), h('div', { class: 'mt-2' }, 'A backup is kept, and you can press Undo afterwards.')],
    ok: 'Delete', cancel: 'Keep it', danger: true,
  });
  if (!yes) return;
  const run = async () => {
    hideToast('delete-failed');
    const res = await api.deleteEntry(r.date, r.id);
    if (res.ok) toast({ kind: 'info', title: 'Deleted', message: `${r.date} · ${what}. Press Undo at the top to bring it back.` });
    else toast({ kind: 'danger', id: 'delete-failed', title: 'Not deleted', message: res.error, sticky: true, actions: [{ label: 'Try again', onClick: run }] });
    await refresh();
  };
  await run();
}

function editEntry(r) {
  if (r.type === 'GATE_PASS') { const p = passOf(r); if (p) { go('gatepass'); gatePage.edit(p); } return; }
  go('entries');
  entryCard.edit(r);
}
const printRow = (r) => { const p = passOf(r); if (p) printPass(p); };

// ---------- pages ----------
function go(page) {
  if (!PAGES[page]) page = 'entries';
  state.page = page;
  if (location.hash !== '#' + page) history.replaceState(null, '', '#' + page);
  render();
}

function renderTabs() {
  for (const a of $('pageTabs').querySelectorAll('[data-page]')) {
    const on = a.dataset.page === state.page;
    a.parentElement.classList.toggle('active', on);
    a.classList.toggle('active', on);
    a.setAttribute('aria-selected', String(on));
  }
  for (const p of document.querySelectorAll('[data-page-pane]')) p.hidden = p.dataset.pagePane !== state.page;
  $('pageTitle').textContent = state.page === 'entries' ? 'Today · ' + today() : PAGES[state.page];
  $('pageActions').replaceChildren(...(state.page === 'history' && state.months.length ? [historyPane.controls] : []));
}

function render() {
  renderTabs();
  $('folderName').textContent = state.dataDir;
  $('folderBadge').className = 'badge ' + (api.isSample ? 'bg-warning-lt' : 'bg-blue-lt');
  $('folderBadge').title = api.isSample ? 'Made-up sample data, kept in this browser only' : 'Your data folder';
  $('undoBtn').disabled = !state.undo;
  $('undoBtn').title = state.undo ? `Undo: ${state.undo}` : 'Nothing to undo';
  if (state.page === 'entries') renderEntries();
  if (state.page === 'gatepass') gatePage.refresh();
  if (state.page === 'history') renderHistory();
  if (state.page === 'settings') renderSettings();
}

// Entries: today's cards, the entry card, and the table of this month and last month.
const entriesPane = { cards: h('div', { class: 'mb-3' }) };
function buildEntries() {
  entryCard = createEntryCard({ rows: () => state.rows, onSaved: refresh });
  recentGrid = createEntriesGrid({ onEdit: editEntry, onDelete: deleteEntry, onPrint: printRow });
  $('page-entries').replaceChildren(
    entriesPane.cards,
    h('div', { class: 'mb-3' }, entryCard.el),
    h('h3', { class: 'mb-2' }, 'This month and last month'),
    recentGrid.el);
}
function renderEntries() {
  const t = today();
  entriesPane.cards.replaceChildren(summaryCards(state.rows.filter((r) => r.date === t), state.rows, t));
  entryCard.refresh();
  const thisMonth = Calc.monthOf(t), lastMonth = Calc.prevMonth(thisMonth);
  recentGrid.setRows(state.rows.filter((r) => r.date.startsWith(thisMonth) || r.date.startsWith(lastMonth)));
}

// History: pick a month, see its summary cards (stock and bags in hand as at the month's end) and its table.
const historyPane = { select: h('select', { class: 'form-select', id: 'monthSelect', 'aria-label': 'Month' }), note: h('div', { class: 'text-secondary' }), cards: h('div', { class: 'mb-3' }), body: h('div') };
function buildHistory() {
  historyGrid = createEntriesGrid({ onEdit: editEntry, onDelete: deleteEntry, onPrint: printRow });
  historyPane.select.addEventListener('change', () => { state.historyMonth = historyPane.select.value; historyGrid.reset(state.historyMonth); renderHistory(); });
  historyPane.body.append(
    historyPane.cards, historyGrid.el);
  // The month picker sits in the page header, so the month's cards and table start higher up.
  historyPane.controls = h('div', { class: 'd-flex align-items-center gap-2' },
    h('div', { class: 'text-secondary small text-end' }, historyPane.note),
    h('label', { class: 'visually-hidden', for: 'monthSelect' }, 'Month'), historyPane.select);
}
function renderHistory() {
  const pane = $('page-history');
  if (!state.months.length) {
    pane.replaceChildren(emptyState('calendar-month', 'Nothing saved yet', 'Add your first entry on the Entries page; each month then shows here.'));
    return;
  }
  if (!pane.contains(historyPane.body)) pane.replaceChildren(historyPane.body);
  const ym = state.months.includes(state.historyMonth) ? state.historyMonth : state.months[0];
  if (state.historyMonth !== ym) { state.historyMonth = ym; historyGrid.reset(ym); }
  historyPane.select.replaceChildren(...state.months.map((m) => h('option', { value: m }, `${m} (${monthLabel(m)})`)));
  historyPane.select.value = ym;
  const monthRows = state.rows.filter((r) => r.date.startsWith(ym));
  historyPane.note.textContent = `${fmt(monthRows.length)} entries. Stock and bags in hand are as at the end of the month.`;
  historyPane.cards.replaceChildren(summaryCards(monthRows, state.rows, Calc.lastDayOfMonth(ym)));
  historyGrid.setRows(monthRows);
}

const emptyState = (ic, title, text) => h('div', { class: 'card' }, h('div', { class: 'card-body' }, h('div', { class: 'empty' },
  h('div', { class: 'empty-icon' }, icon(ic, 'text-secondary')), h('p', { class: 'empty-title' }, title), h('p', { class: 'empty-subtitle text-secondary' }, text))));

// Settings: the data folder (Change folder), the backups (Restore) and the change log (Put back).
// Every restore backs up the month first and can be undone, so nothing here loses data.
const ACTION = { add: 'Added', edit: 'Edited', delete: 'Deleted', undo: 'Undo', restore: 'Restored' };
const LOG_PAGE = 100;
let logShown = LOG_PAGE, settingsSeq = 0;

async function changeFolder() {
  const res = await api.openFolder();
  if (res.canceled) return;
  if (res.ok) toast({ kind: 'success', title: 'Folder changed', message: `Now using the folder "${res.dataDir}". ${res.copied} month file(s) copied there.` });
  else toast({ kind: 'danger', title: 'Folder not changed', message: res.error, sticky: true });
  await refresh();
}

async function restore(b) {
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

async function renderSettings() {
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
      h('button', { type: 'button', class: 'btn btn-primary', onclick: changeFolder }, icon('folder-symlink'), 'Change folder'),
      h('div', { class: 'form-hint mt-2' }, api.isSample
        ? 'This is the made-up sample data, kept in this browser only. Change folder opens a real folder; the sample is not copied into it.'
        : 'Pick another folder (for example a USB drive or a OneDrive folder). Month files are copied there; files already there are never overwritten.')));

  const backupsCard = cardOf('restore', 'Backups', 'Before every change, the month file is copied into the backups folder. The newest 30 are kept. Restore puts a month back as it was.',
    !backups.length ? h('div', { class: 'card-body text-secondary' }, 'No backups yet. One is made with your first entry.') : h('div', { class: 'table-responsive' },
      h('table', { class: 'table table-vcenter card-table', 'data-testid': 'backups' },
        h('thead', {}, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'Month'), h('th', {}, 'Made'), h('th', { class: 'text-end' }, 'Entries'), h('th', { class: 'w-1' }))),
        h('tbody', {}, backups.map((x) => h('tr', {},
          h('td', {}, when(x.time)), h('td', {}, x.month), h('td', {}, x.label), h('td', { class: 'text-end' }, String(x.rows)),
          h('td', {}, h('button', { type: 'button', class: 'btn btn-sm', onclick: () => restore(x) }, icon('restore'), 'Restore'))))))));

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
            h('td', { class: 'text-end' }, bk ? h('button', { type: 'button', class: 'btn btn-sm', onclick: () => restore(bk) }, icon('arrow-back-up'), 'Put back')
              : h('span', { class: 'small text-secondary text-nowrap' }, 'backup removed')));
        })))),
    log.length > logShown && h('div', { class: 'card-footer' }, h('button', { type: 'button', class: 'btn', onclick: () => { logShown += LOG_PAGE; renderSettings(); } }, 'Show older changes')));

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

// ---------- start ----------
async function boot() {
  const status = await api.status();
  if (status.state !== 'ready') { showStart(status); return; }
  $('start').hidden = true;
  for (const id of ['pageTabs', 'pageHeader', 'folderBadge', 'undoBtn']) $(id).hidden = false;
  state.page = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'entries';
  await refresh();
}

function init() {
  setTheme(localStorage.getItem('mill.theme') === 'dark' ? 'dark' : 'light');
  $('themeBtn').addEventListener('click', () => setTheme(document.documentElement.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark', true));
  // The brand goes to the home page (Entries) without leaving the page; on the start screen it stays there.
  $('brandLink').addEventListener('click', (e) => { e.preventDefault(); if ($('start').hidden) go('entries'); });
  $('undoBtn').addEventListener('click', undo);
  $('openBtn').addEventListener('click', () => startAction(api.openFolder));
  $('resumeBtn').addEventListener('click', () => startAction(api.resume));
  $('sampleCard').hidden = !sampleWanted(location.search);
  $('sampleBtn').addEventListener('click', () => startAction(api.openSample));
  for (const a of $('pageTabs').querySelectorAll('[data-page]')) a.addEventListener('click', (e) => { e.preventDefault(); go(a.dataset.page); });
  addEventListener('hashchange', () => { if ($('start').hidden) go(location.hash.slice(1)); });
  buildEntries();
  gatePage = createGatePassPage({ rows: () => state.rows, onSaved: refresh, onDelete: deletePass, onPrint: printPass });
  $('page-gatepass').replaceChildren(gatePage.el);
  buildHistory();
  initPWA(() => !!entryCard.editing || !!gatePage.editing);
  boot();
}

init();
