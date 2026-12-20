// The data folder: opened once (File System Access API, Chrome/Edge on a computer) and remembered in
// IndexedDB, so the next visit resumes with one click. Same database and key as v1, so a folder
// remembered by v1 still gets "Continue". The screens talk to the disk only through `api`.
import { copyMonths, createStore } from './store.js';
import { SAMPLE_URL, writeSample } from './sample.js';

const DB = 'mill-management-software';
const STORE = 'handles';

function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(STORE, mode);
      const r = fn(tx.objectStore(STORE));
      tx.oncomplete = () => { db.close(); resolve(r.result); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}
const remember = (h) => idb('readwrite', (s) => s.put(h, 'folder')).catch(() => {});
const recall = () => idb('readonly', (s) => s.get('folder')).catch(() => undefined);

const RW = { mode: 'readwrite' };
// The printed gate pass settings v2.1-v3.0 kept in this browser: used until the folder has its own settings.json, which
// then takes them along with the first settings change (a one-time copy, D-062).
function legacy() {
  const out = {};
  const name = localStorage.getItem('mill.slipName'), rates = localStorage.getItem('mill.slipRates');
  if (name) out.mill_name = name;
  if (rates != null) out.print_rates = rates !== '0';
  return out;
}
const storeFor = (h) => createStore(h, { legacy });
let store = null;
let sample = false; // the open folder is the made-up sample in browser storage

// File errors get a plain message; rule errors (no DOMException name) pass through as they are.
function friendly(err, keep = '') {
  const n = err && err.name;
  if (n === 'NoModificationAllowedError' || n === 'InvalidStateError') {
    return 'Could not save: the CSV file is open in another program (for example Excel) or is read-only. Close it and try again.' + keep;
  }
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Could not save: this page no longer has permission to the folder. Reload the page and press Continue.' + keep;
  if (n === 'NotFoundError') return 'Could not save: the folder is not there any more (a USB drive unplugged?). Plug it in, or open another folder in Settings.' + keep;
  if (n === 'QuotaExceededError') return 'Could not save: the disk is full.' + keep;
  if (n && n !== 'Error') return `Could not save (${n}): ${err.message}${keep}`;
  return err && err.message ? err.message : String(err);
}
const wrap = (fn, keep) => async (...a) => {
  if (!store) return { ok: false, error: 'No folder is open.' };
  try { const res = await fn(...a); return { ok: true, ...res, warning: store.warning }; } catch (err) { console.warn(err); return { ok: false, error: friendly(err, keep) }; }
};

export const api = {
  // 'unsupported' | 'none' (never opened a folder) | 'prompt' (one click to continue) | 'ready'
  // A remembered folder is never opened by itself, even when the browser still has permission
  // ("Allow on every visit"): every visit starts on the start screen and Continue opens it.
  async status() {
    if (store) return { state: 'ready', name: store.dir.name };
    if (!('showDirectoryPicker' in window)) return { state: 'unsupported' };
    const h = await recall();
    return h ? { state: 'prompt', name: h.name } : { state: 'none' };
  },
  // Needs a click (the browser asks "Let this site edit files?").
  async resume() {
    const h = await recall();
    if (!h) return { ok: false, error: 'No folder remembered. Open one.' };
    if ((await h.requestPermission(RW)) !== 'granted') return { ok: false, error: 'Permission was not given. Press Continue again and choose "Allow".' };
    store = storeFor(h);
    sample = false;
    return { ok: true, name: h.name };
  },
  // First visit, or Settings > Change folder. Month files already open are copied into the new
  // folder, never overwriting what is there.
  async openFolder() {
    let h;
    try {
      h = await window.showDirectoryPicker({ id: 'mill-data', mode: 'readwrite', startIn: 'documents' });
    } catch (err) {
      if (err && err.name === 'AbortError') return { ok: false, canceled: true };
      return { ok: false, error: 'Could not open that folder: ' + err.message };
    }
    if ((await h.queryPermission(RW)) !== 'granted' && (await h.requestPermission(RW)) !== 'granted') {
      return { ok: false, error: 'Permission was not given to edit files in that folder.' };
    }
    try {
      const old = store && !sample && store.dir; // sample data is never copied into a real folder
      const copied = old && !(await old.isSameEntry(h)) ? await copyMonths(old, h) : 0;
      store = storeFor(h);
      sample = false;
      await remember(h);
      return { ok: true, dataDir: h.name, copied };
    } catch (err) {
      return { ok: false, error: 'Could not use that folder: ' + friendly(err) };
    }
  },
  // "Try with sample data": a fresh copy of the made-up sample folder in this browser's private storage
  // (OPFS). Not remembered, so the next visit starts on the start screen as usual.
  async openSample() {
    try {
      const res = await fetch(SAMPLE_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`could not download it (${res.status})`);
      const dir = await writeSample(await navigator.storage.getDirectory(), await res.json());
      store = createStore(dir);
      sample = true;
      return { ok: true, name: dir.name };
    } catch (err) {
      return { ok: false, error: 'Could not open the sample data: ' + (err && err.message ? err.message : err) };
    }
  },
  get isSample() { return sample; },
  async load() {
    if (!store) return { dataDir: '', months: [], rows: [] };
    try {
      return { dataDir: store.dir.name, ...(await store.load()) };
    } catch (err) {
      return { dataDir: store.dir.name, months: [], rows: [], error: 'Could not read the data files: ' + friendly(err) };
    }
  },
  addEntry: wrap(async (input) => ({ row: await store.add(input) }), ' Your entry is still in the form.'),
  updateEntry: wrap(async (date, id, input) => {
    const row = await store.update(date, id, input);
    if (!row) throw new Error('Entry not found. It may have been deleted.');
    return { row };
  }, ' Your changes are still in the form.'),
  deleteEntry: wrap(async (date, id) => {
    if (!(await store.remove(date, id))) throw new Error('Entry not found. It may already be deleted.');
    return {};
  }),
  saveGatePass: wrap(async (input, edit) => {
    const rows = await store.saveGatePass(input, edit);
    if (!rows) throw new Error('Gate pass not found. It may have been deleted.');
    return { rows };
  }, ' The gate pass is still in the form.'),
  deleteGatePass: wrap(async (date, passNo) => {
    if (!(await store.removeGatePass(date, passNo))) throw new Error('Gate pass not found. It may already be deleted.');
    return {};
  }),
  // The folder's settings (bag sizes, Choker limit, printed gate pass): saved with a backup, a log line and Undo.
  saveSettings: wrap(async (next, label) => ({ settings: await store.saveSettings(next, label) }), ' Nothing was changed.'),
  undo: wrap(async () => ({ label: await store.undo() })),
  listBackups: wrap(async () => ({ backups: await store.listBackups() })),
  readLog: wrap(async () => ({ log: await store.readLog() })),
  restoreBackup: wrap(async (name) => ({ backup: await store.restore(name) })),
};
