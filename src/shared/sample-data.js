// Sample entries for the samples/ CSVs and the browser preview. Placeholder names only.
// Every row is made by Calc.buildEntry, checked against the rows before it, so samples follow
// the same rules as real entries. Seeded random numbers: the same dates give the same rows.
'use strict';

const Calc = require('./calc');

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

// Inputs for one day. `rand` is a seeded random function, `inHand` the empty bags in hand.
function dayInputs(date, rand, inHand) {
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const out = [];
  const lots = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < lots; i++) {
    const bags = 15 + Math.floor(rand() * 30);
    const rate = pick(['24.5', '25', '25.5', '26', '26.25']);
    const byTotal = rand() < 0.3;
    const kgs = bags * 50;
    out.push({
      type: 'WHEAT_IN', date, bags: String(bags), weight_kg: String(kgs),
      ...(byTotal ? { price_by: 'total', amount: String(Math.round(kgs * Number(rate))) } : { price_by: 'rate', rate_per_kg: rate }),
      party: pick(['Supplier A', 'Supplier B', 'Supplier C', '']),
      note: rand() < 0.15 ? 'Paid by bank, "half" now' : '',
    });
  }
  const bags = 25 + Math.floor(rand() * 15);
  const kgs = bags * 50;
  const atta = Math.round(kgs * (0.68 + rand() * 0.04));
  const maida = Math.round(kgs * 0.08);
  const suji = Math.round(kgs * 0.05);
  const dalia = rand() < 0.5 ? Math.round(kgs * 0.03) : 0;
  const chokar = Math.round(kgs * 0.12);
  out.push({
    type: 'PRODUCTION', date, bags: String(bags), weight_kg: String(kgs),
    atta_kg: String(atta), maida_kg: String(maida), suji_kg: String(suji), dalia_kg: String(dalia), chokar_kg: String(chokar),
    note: '',
  });
  const avail = inHand + bags;
  if (rand() < 0.5 && avail > 40) {
    const n = 20 + Math.floor(rand() * 20);
    out.push(rand() < 0.5
      ? { type: 'EMPTY_BAGS_SOLD', date, bags: String(n), price_by: 'rate', rate_per_bag: pick(['5', '6', '6.5']), party: pick(['Buyer A', 'Buyer B', '']) }
      : { type: 'EMPTY_BAGS_SOLD', date, bags: String(n), price_by: 'total', amount: String(n * 6), party: 'Buyer A' });
  }
  if (rand() < 0.2) out.push({ type: 'EMPTY_BAGS_DISCARDED', date, bags: String(1 + Math.floor(rand() * 3)), note: pick(['torn', 'wet', 'lost']) });
  return out;
}

// Rows for each date in `dates` (YYYY-MM-DD, oldest first), after the rows already in `before`.
// Returns only the new rows, each with id and created_at set.
function makeRows(dates, before = [], seed = 7) {
  const rand = rng(seed);
  const all = before.slice();
  const made = [];
  let n = 0;
  for (const date of dates) {
    let k = 0;
    for (const input of dayInputs(date, rand, Calc.bagsInHand(all))) {
      const { row, error } = Calc.buildEntry(input, all);
      if (error) throw new Error(`sample ${date}: ${error}`);
      n++;
      k++;
      row.id = `sample-${date}-${String(n).padStart(4, '0')}`;
      // Entered through the day, in order.
      row.created_at = `${date}T${String(3 + k).padStart(2, '0')}:${String((n * 7) % 60).padStart(2, '0')}:00.000Z`;
      all.push(row);
      made.push(row);
    }
  }
  return made;
}

// Every date of a month (YYYY-MM), or only up to `last` (YYYY-MM-DD).
function monthDates(ym, last) {
  const end = last || Calc.lastDayOfMonth(ym);
  const out = [];
  for (let d = 1; d <= 31; d++) {
    const date = `${ym}-${String(d).padStart(2, '0')}`;
    if (date > end || !Calc.isValidDate(date)) break;
    out.push(date);
  }
  return out;
}

module.exports = { makeRows, monthDates };
