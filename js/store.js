// The register on disk: one CSV per month in the folder you opened, plus backups/ beside them.
// Works on a File System Access directory handle (Chrome/Edge), or anything with the same few
// methods (the unit tests pass an in-memory one). Nothing here touches the network or browser storage.
//
// Every change (add, edit, delete, undo, restore):
//   1. copies the month file as it is now into backups/ (the change stops if that fails),
//   2. writes the new month file safely (writeVerified), then
//   3. deletes all but the newest KEEP_BACKUPS backups.
//   4. adds one line per entry that changed to log.csv (time, action, before -> after, and the backup
//      that holds the month as it was), so any change can be traced and put back from Settings.
// Undo puts back the month file as it was before the last change (kept in memory for this visit).
import Papa from './papa.js';
import Calc from './calc.js';
import Csv from './csv.js';

export const BACKUP_DIR = 'backups';
export const KEEP_BACKUPS = 30;
export const UNDO_LIMIT = 20;
export const LOG_FILE = 'log.csv';
export const LOG_COLUMNS = ['time', 'action', 'month', 'entry_date', 'entry_id', 'type', 'what', 'before', 'after', 'backup'];

const MONTH_FILE = /^(\d{4}-\d{2})\.csv$/;
// backups/2026-12_2026-12-19_125501_edit.csv: month, when it was copied, and what change followed.
const BACKUP_FILE = /^(\d{4}-\d{2})_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})_([a-z]+)\.csv$/;
const ACTIONS = { add: 'Before adding', edit: 'Before editing', delete: 'Before deleting', undo: 'Before undo', restore: 'Before restoring' };

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
// ignoreBOM keeps the BOM, so a backup is a byte-for-byte copy and verification compares exactly.
const decode = (buf) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(buf);

async function readText(dir, name) {
  const fh = await dir.getFileHandle(name).catch((e) => { if (e && e.name === 'NotFoundError') return null; throw e; });
  return fh ? decode(await (await fh.getFile()).arrayBuffer()) : null;
}

async function writeFile(dir, name, text) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  try {
    await w.write(text);
    await w.close(); // the browser swaps the new content in only here, so a failure leaves the old file
  } catch (e) {
    await (w.abort ? w.abort() : Promise.resolve()).catch(() => {});
    throw e;
  }
  const back = await readText(dir, name);
  if (back !== text) throw Object.assign(new Error(`${name} did not read back the same as it was written.`), { name: 'VerifyError' });
}

// Safe write: the new content goes to <name>.tmp and is checked by reading it back; only then is
// <name> replaced (and checked again), and the .tmp removed. If anything fails, <name> is either
// untouched or the new content is still in <name>.tmp: nothing is lost.
export async function writeVerified(dir, name, text) {
  await writeFile(dir, name + '.tmp', text);
  await writeFile(dir, name, text);
  await dir.removeEntry(name + '.tmp').catch(() => {});
}

export async function listMonths(dir) {
  const out = [];
  for await (const e of dir.values()) {
    const m = e.kind === 'file' && MONTH_FILE.exec(e.name);
    if (m) out.push(m[1]);
  }
  return out.sort().reverse();
}

export async function readMonth(dir, ym) {
  const text = await readText(dir, ym + '.csv');
  return text == null ? [] : Csv.parseMonth(text);
}

// shortcut: reads every month on each refresh; fine for years at ~1,500 rows/month,
// upgrade to per-month caching if it ever feels slow.
export async function readAll(dir) {
  const months = await listMonths(dir);
  return (await Promise.all(months.map((ym) => readMonth(dir, ym)))).flat();
}

const backupsDir = (dir, create) => dir.getDirectoryHandle(BACKUP_DIR, { create });

export function parseBackupName(name) {
  const m = BACKUP_FILE.exec(name);
  if (!m || !ACTIONS[m[8]]) return null;
  const [y, mo, d, h, mi, s] = m.slice(2, 8).map(Number);
  return { name, month: m[1], time: new Date(y, mo - 1, d, h, mi, s), action: m[8], label: ACTIONS[m[8]] };
}

// Newest first. Only files that exactly match the backup name pattern are listed (or ever deleted).
async function backupNames(bdir) {
  const names = [];
  for await (const e of bdir.values()) if (e.kind === 'file' && parseBackupName(e.name)) names.push(e.name);
  const key = (n) => n.slice(8); // the timestamp part sorts as text
  return names.sort((a, b) => key(b).localeCompare(key(a)) || b.localeCompare(a));
}

export async function listBackups(dir) {
  const bdir = await backupsDir(dir, false).catch((e) => { if (e && e.name === 'NotFoundError') return null; throw e; });
  if (!bdir) return [];
  return Promise.all((await backupNames(bdir)).map(async (name) => {
    const text = await readText(bdir, name);
    return { ...parseBackupName(name), rows: Csv.parseMonth(text).length };
  }));
}

// Log lines for the entries that differ between two versions of a month: added, deleted or edited.
export function logLines(beforeRows, afterRows, { time, action, month, backup }) {
  const byId = (rows) => new Map(rows.map((r) => [r.id, r]));
  const a = byId(beforeRows), b = byId(afterRows);
  const line = (r, what, before, after) => ({ time, action, month, entry_date: r.date, entry_id: r.id, type: Calc.typeLabel(r.type), what, before, after, backup });
  const out = [];
  for (const [id, r] of b) {
    const old = a.get(id);
    if (!old) out.push(line(r, 'Entry added', '', Calc.describeFields(r)));
    else {
      const ch = Calc.changedFields(old, r);
      if (ch.length) out.push(line(r, ch.map((c) => `${c.label}: ${c.before || '–'} → ${c.after || '–'}`).join('; '), Calc.describeFields(old), Calc.describeFields(r)));
    }
  }
  for (const [id, r] of a) if (!b.has(id)) out.push(line(r, 'Entry deleted', Calc.describeFields(r), ''));
  if (!out.length) out.push({ time, action, month, entry_date: '', entry_id: '', type: '', what: 'No entries changed', before: '', after: '', backup });
  return out;
}

export async function readLog(dir) {
  const text = await readText(dir, LOG_FILE);
  if (text == null) return [];
  const res = Papa.parse(text.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: true });
  return res.data.map((r) => Object.fromEntries(LOG_COLUMNS.map((c) => [c, r[c] == null ? '' : String(r[c])]))).reverse(); // newest first
}

async function appendLog(dir, lines) {
  const text = await readText(dir, LOG_FILE);
  const old = text == null ? '' : text.replace(/^\uFEFF/, '').replace(/(\r?\n)*$/, '');
  const body = Papa.unparse({ fields: LOG_COLUMNS, data: lines.map((l) => LOG_COLUMNS.map((c) => l[c] ?? '')) }, { header: !old, newline: '\r\n' });
  await writeVerified(dir, LOG_FILE, '\uFEFF' + (old ? old + '\r\n' : '') + body + '\r\n');
}

export function createStore(dir, { now = () => new Date() } = {}) {
  let undo = [];
  let lastWarning;
  let queue = Promise.resolve();
  // One change at a time, in the order asked.
  const serial = (fn) => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };

  // Copy the month file as it is now into backups/, write `text` over it, prune old backups.
  // Returns what undo needs to put it back.
  async function change(ym, text, action, label) {
    const name = ym + '.csv';
    const before = (await readText(dir, name)) ?? Csv.toCsv([]);
    const bdir = await backupsDir(dir, true);
    const taken = new Set(await backupNames(bdir));
    let t = now();
    let bname;
    // Two changes in the same second: move the time on a second so no backup is overwritten.
    while (taken.has((bname = `${ym}_${stamp(t)}_${action}.csv`))) t = new Date(t.getTime() + 1000);
    await writeFile(bdir, bname, before);
    await writeVerified(dir, name, text);
    for (const old of (await backupNames(bdir)).slice(KEEP_BACKUPS)) {
      await bdir.removeEntry(old).catch((e) => console.warn('Could not delete old backup', old, e));
    }
    // The change is saved by now; a log that cannot be written is reported, not hidden.
    let warning;
    try {
      await appendLog(dir, logLines(Csv.parseMonth(before), Csv.parseMonth(text), { time: t.toISOString(), action, month: ym, backup: bname }));
    } catch (e) {
      console.warn('Could not write the change log', e);
      warning = `Saved, but the change log (${LOG_FILE}) could not be written: ${e.message}`;
    }
    lastWarning = warning;
    return { ym, before, label, backup: bname };
  }
  const remember = (step) => { undo = [...undo, step].slice(-UNDO_LIMIT); };

  // Rewrite the month of `date`: fn(rows) gives the new rows, or null when there is nothing to change.
  // One backup, one Undo step and the log lines for the whole change. Returns whether it changed.
  async function rewrite(date, fn, action, label) {
    if (!Calc.isValidDate(date)) throw new Error('Bad date: ' + date);
    const ym = Calc.monthOf(date);
    const next = fn(await readMonth(dir, ym));
    if (!next) return false;
    remember(await change(ym, Csv.toCsv(next), action, typeof label === 'function' ? label() : label));
    return true;
  }
  // Remove the rows of `date` that match. label(first row removed) names the change. Returns true if any was found.
  async function removeWhere(date, match, label) {
    let gone;
    await rewrite(date, (rows) => ((gone = rows.find(match)) ? rows.filter((r) => !match(r)) : null), 'delete', () => label(gone));
    return !!gone;
  }

  return {
    dir,
    async load() {
      return { months: await listMonths(dir), rows: await readAll(dir), undo: undo.length ? undo[undo.length - 1].label : null };
    },

    // Validate and add one entry. Throws on bad input or a failed write. All months are read so the
    // rules that need totals (empty bags in hand, wheat stock, the hour already saved) see every saved row.
    add: (input) => serial(async () => {
      const { row, error } = Calc.buildEntry(input, await readAll(dir));
      if (error) throw new Error(error);
      row.id = crypto.randomUUID();
      row.created_at = now().toISOString();
      await rewrite(row.date, (rows) => [...rows, row], 'add', `add ${Calc.typeLabel(row.type)} ${row.date}`);
      return row;
    }),

    // Edit one entry (D-038, D-040): same checks as a new entry, with the edited row left out of the
    // stock and bags-in-hand counts; rewritten in place keeping id, created_at and date.
    // Returns the saved row, or null if not found.
    update: (date, id, input) => serial(async () => {
      if (!input || input.date !== date) throw new Error('The date of a saved entry cannot be changed. Delete it and enter it again.');
      const all = await readAll(dir);
      let saved = null;
      await rewrite(date, (rows) => {
        const i = rows.findIndex((r) => r.id === id);
        if (i < 0) return null;
        const old = rows[i];
        if (!Calc.canEdit(old)) throw new Error('This entry cannot be edited. Delete it and enter it again.');
        const { row, error } = Calc.buildEntry(input, all, id);
        if (error) throw new Error(error);
        saved = Object.assign(row, { id: old.id, created_at: old.created_at, date: old.date, updated_at: now().toISOString() });
        return rows.map((r, j) => (j === i ? row : r));
      }, 'edit', `edit ${Calc.typeLabel(input.type)} ${date}`);
      return saved;
    }),

    // Remove one entry. Returns true if it was found.
    remove: (date, id) => serial(() => removeWhere(date, (r) => r.id === id, (r) => `delete ${Calc.typeLabel(r.type)} ${date}`)),

    // Save a gate pass (D-051): its item lines are rows of its month file, written in one change (one
    // backup, one Undo step, one log line per line). edit: { date, pass_no } of the saved pass it replaces;
    // its lines are rewritten in place, keeping their ids and created_at where a line is still there.
    // Returns the saved rows, or null when the pass being edited is gone.
    saveGatePass: (input, edit) => serial(async () => {
      if (edit && (!input || input.date !== edit.date)) throw new Error('The date of a saved gate pass cannot be changed. Delete it and enter it again.');
      const { rows: lines, error } = Calc.buildGatePass(input, await readAll(dir), edit && edit.pass_no);
      if (error) throw new Error(error);
      const t = now().toISOString();
      const mine = (r) => edit && r.type === 'GATE_PASS' && r.date === edit.date && r.pass_no === String(edit.pass_no);
      const done = await rewrite(input.date, (rows) => {
        const old = rows.filter(mine);
        if (edit && !old.length) return null;
        lines.forEach((r, i) => {
          const o = old[i];
          Object.assign(r, o ? { id: o.id, created_at: o.created_at, updated_at: t } : { id: crypto.randomUUID(), created_at: edit ? old[0].created_at : t, updated_at: edit ? t : '' });
        });
        const at = edit ? rows.findIndex(mine) : rows.length;
        const next = rows.filter((r) => !mine(r));
        next.splice(at, 0, ...lines);
        return next;
      }, edit ? 'edit' : 'add', `${edit ? 'edit' : 'add'} Gate pass ${lines[0].pass_no} ${input.date}`);
      return done ? lines : null;
    }),

    // Remove every line of one gate pass. Returns true if it was found.
    removeGatePass: (date, passNo) => serial(() => removeWhere(date, (r) => r.type === 'GATE_PASS' && r.date === date && r.pass_no === String(passNo), () => `delete Gate pass ${passNo} ${date}`)),

    // Put the month file back as it was before the last change. Returns what was undone, or null.
    undo: () => serial(async () => {
      const step = undo[undo.length - 1];
      if (!step) return null;
      await change(step.ym, step.before, 'undo');
      undo = undo.slice(0, -1);
      return step.label;
    }),

    listBackups: () => listBackups(dir),
    readLog: () => readLog(dir),
    // A problem after the last change was saved (the change log), or undefined.
    get warning() { return lastWarning; },

    // Make a backup the month file again (the current file is backed up first, and Undo can go back).
    restore: (name) => serial(async () => {
      const info = parseBackupName(name);
      if (!info) throw new Error('Not a backup file: ' + name);
      const text = await readText(await backupsDir(dir, false), name);
      if (text == null) throw new Error('That backup is no longer in the backups folder.');
      Csv.parseMonth(text); // must still be a readable CSV
      remember(await change(info.month, text, 'restore', `restore ${info.month} from backup`));
      return info;
    }),
  };
}

// Copy month CSVs into another folder, never overwriting files already there. Returns the count.
export async function copyMonths(from, to) {
  let copied = 0;
  for (const ym of await listMonths(from)) {
    if ((await readText(to, ym + '.csv')) != null) continue;
    await writeVerified(to, ym + '.csv', await readText(from, ym + '.csv'));
    copied++;
  }
  return copied;
}
