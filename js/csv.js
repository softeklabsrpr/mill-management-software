// Month CSV text <-> rows, with PapaParse (D-025). Pure: no file access, so the store,
// the samples script and the tests all share it. Same format as v1 and the desktop app wrote:
// UTF-8 with a BOM (so Excel shows ₹ and Hindi names), CRLF line ends, columns in COLUMNS order.
import Papa from './papa.js';
import { COLUMNS } from './rows.js';

// Every row gets every known column as a string, even if the file was edited by hand.
// The BOM we write (and that Excel itself may add) is stripped; CRLF and LF both read fine.
export function parseMonth(text) {
  const res = Papa.parse(String(text).replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: true });
  return res.data.map((r) => Object.fromEntries(COLUMNS.map((c) => [c, r[c] == null ? '' : String(r[c])])));
}

export function toCsv(rows) {
  const csv = Papa.unparse({
    fields: COLUMNS,
    data: rows.map((r) => COLUMNS.map((c) => (r[c] === undefined || r[c] === null ? '' : r[c]))),
  }, { newline: '\r\n' });
  return '\uFEFF' + csv + '\r\n';
}

export default { parseMonth, toCsv };
