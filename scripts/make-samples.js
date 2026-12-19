// Regenerates samples/2026-11.csv with the app's own entry builder (scripts/sample-data.js)
// and the app's own CSV writer (js/csv.js). Placeholder names only. Run: npm run samples
import { writeFileSync } from 'node:fs';
import Csv from '../js/csv.js';
import { makeRows, monthDates } from './sample-data.js';

const rows = makeRows(monthDates('2026-11'));
writeFileSync(new URL('../samples/2026-11.csv', import.meta.url), Csv.toCsv(rows), 'utf8');
console.log(`samples/2026-11.csv: ${rows.length} rows`);
