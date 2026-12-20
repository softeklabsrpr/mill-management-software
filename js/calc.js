// The mill's rules and sums in one object for the screens, the store, the scripts and the tests: `Calc.x`.
// Pure JS (no DOM, no files), in five small modules:
//   products.js  products and bag sizes (the one place to change them)
//   rows.js      CSV columns, entry types, number / date helpers
//   entries.js   the entry rules (wheat bought, production by the hour, empty bags, stock corrections), Edit, changes
//   passes.js    gate pass rules
//   sums.js      stock and summaries
import * as products from './products.js';
import * as rows from './rows.js';
import * as entries from './entries.js';
import * as passes from './passes.js';
import * as sums from './sums.js';

const Calc = { ...products, ...rows, ...entries, ...passes, ...sums };
export default Calc;
