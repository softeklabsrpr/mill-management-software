// Regenerates samples/2026-11.csv with the app's own entry builder (src/shared/sample-data.js)
// and the app's own CSV writer (src/shared/csv.js). Placeholder names only. Run: npm run samples
'use strict';

const fs = require('fs');
const path = require('path');
const Csv = require('../src/shared/csv');
const { makeRows, monthDates } = require('../src/shared/sample-data');

const rows = makeRows(monthDates('2026-11'));
fs.writeFileSync(path.join(__dirname, '..', 'samples', '2026-11.csv'), Csv.toCsv(rows), 'utf8');
console.log(`samples/2026-11.csv: ${rows.length} rows`);
