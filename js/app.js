// The interface: stock Tabler markup and components (window.tabler) and AG Grid's default Quartz theme (window.agGrid).
// Rules and sums live in calc.js, the month files in store.js, the folder in api.js (all plain ES modules).
// Pages (horizontal tabs in the top bar): Entries (opens first), History, Settings. Until a folder is open,
// the start screen asks for one (first visit) or for one click to continue.
import Calc from './calc.js';
import * as Config from './config.js';
import { api } from './api.js';
import { $, h, icon, toast, hideToast, confirmModal } from './ui.js';
import { fmt, kg, today, monthLabel } from './format.js';
import { summaryCards } from './cards.js';
import { createEntryCard } from './forms.js';
import { createEntriesGrid } from './grid.js';
import { createGatePassPage, printPass } from './gatepass.js';
import { renderSettings } from './settings.js';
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
  Object.assign(state, { rows: d.rows, months: d.months, dataDir: d.dataDir, undo: d.undo || null, settingsSaved: !!d.settingsSaved });
  // The folder's bag sizes, Choker limit and printed gate pass settings (settings.json, D-060) apply to every screen.
  Config.use(d.settings || Config.defaults(d.rows));
  const error = d.error || d.settingsError;
  $('dataError').hidden = !error;
  $('dataErrorText').textContent = error || '';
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

// Delete after asking first. A failed delete offers Try again; a done one can be undone.
async function confirmDelete({ title, what, note, call }) {
  const yes = await confirmModal({
    title, body: [h('div', {}, what), h('div', { class: 'mt-2' }, (note ? note + ' ' : '') + 'A backup is kept, and you can press Undo afterwards.')],
    ok: 'Delete', cancel: 'Keep it', danger: true,
  });
  if (!yes) return;
  const run = async () => {
    hideToast('delete-failed');
    const res = await call();
    if (res.ok) toast({ kind: 'info', title: 'Deleted', message: `${what}. Press Undo at the top to bring it back.` });
    else toast({ kind: 'danger', id: 'delete-failed', title: 'Not deleted', message: res.error, sticky: true, actions: [{ label: 'Try again', onClick: run }] });
    await refresh();
  };
  await run();
}

// A whole gate pass (all its items).
async function deletePass(p) {
  await confirmDelete({
    title: 'Delete this gate pass?', note: 'All its items are deleted.',
    what: `${p.date} · Gate pass ${p.pass_no} · ${p.party} · ${p.items.length} ${p.items.length === 1 ? 'item' : 'items'}, ${fmt(p.bags)} bags, ${kg(p.kg)}`,
    call: () => api.deleteGatePass(p.date, p.pass_no),
  });
  if (gatePage.editing && gatePage.editing.pass_no === p.pass_no && gatePage.editing.date === p.date) gatePage.stopEditing();
}

async function deleteEntry(r) {
  if (r.type === 'GATE_PASS') { const p = passOf(r); if (p) await deletePass(p); return; }
  const what = [Calc.typeLabel(r.type), r.hour && Calc.hourLabel(r.hour), r.bags && fmt(r.bags) + ' bags', r.weight_kg && kg(r.weight_kg)].filter(Boolean).join(', ');
  await confirmDelete({ title: 'Delete this entry?', note: '', what: `${r.date} · ${what}${r.note ? ` · ${r.note}` : ''}`, call: () => api.deleteEntry(r.date, r.id) });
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
  if (state.page === 'settings') renderSettings(state, refresh);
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
