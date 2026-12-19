# Mill Management Software

A simple register for a flour mill, in the browser: wheat bought, the day's production (wheat
processed and the kg made of Atta, Maida, Maida 2nd, Suji, Dalia, Chokar, Chokar fine), the empty wheat bags
left to sell or throw away, gate passes for goods leaving the mill (printed as a slip), and the product stock.

**Open it:** [softeklabsrpr.github.io/mill-management-software](https://softeklabsrpr.github.io/mill-management-software/)
in **Google Chrome** or **Microsoft Edge** on a Windows computer.

Status: **v2.1.1** (compact summary cards, "Try with sample data" on `?sample=1`; v2.1.0: gate passes, product stock, Maida 2nd / Chokar fine, product shares: D-050 to D-052). A static web app with no build step: [Tabler](https://tabler.io) (Bootstrap-based UI kit)
and Tabler Icons for the screens, [AG Grid Community](https://www.ag-grid.com) (default Quartz theme) for the
tables, [PapaParse](https://www.papaparse.com) for the CSV files, and plain JavaScript modules. All of them are
vendored under `vendor/` with their licences and load from the site itself. Hosted free on GitHub Pages. Your
data never leaves your computer: it is kept as CSV files in a folder you pick. Works offline after the first
visit. One calm colour scheme (Tabler's blue for actions and selection, grays for the rest, green / red only
for success / errors), light by default, or dark with the moon button (the choice is remembered; the computer's dark setting is not followed). v2.0.0 rebuilt the screens on the stack of the
account app (D-049); every rule, file and behaviour of v1.0.0 is the same, and v1 data folders open as they
are. Earlier versions (v0.x) were a Windows desktop app (Electron); their CSV files also read as they are (D-046).

## First use

1. Open the link above in Chrome or Edge.
2. The app opens on a start screen until a folder is open. Press **Choose data folder** and pick a folder for the register: an empty one to start (for example
   `Documents\Mill data`), or the folder that already has your month files (`2026-12.csv` …,
   from the desktop app: `Documents\AATA Factory\data`). Choose **Edit files** / **Allow** when
   the browser asks.
3. Next time, press **Continue with <folder>** (one click; the browser may ask Allow again). The app
   never opens a folder by itself. **Settings > Change folder** switches to another one.

When a new version is published, a box says **Update available** with **Reload**. The version
is shown next to the name at the top.

## Screens

Top bar: the name and version, then the page tabs **Entries** (opens first), **Gate pass**, **History**, **Settings**
(horizontal tabs), and on the right the data folder, **Undo** and the dark / light switch.

- **Entries**
  - **Today** cards: wheat bought (bags, kg, ₹), wheat processed (bags, kg), products made (total
    kg, and per product with its share %), wastage kg and yield %, empty bags in hand, wheat stock in hand
    (bags, kg = all wheat bought − all wheat processed), sent out on gate passes (passes, bags, kg, ₹),
    and product stock in hand (kg per product).
  - The entry card, with four tabs across its top (D-049, replaces the vertical tabs of D-042):
    **Wheat bought** | **Production** | **Empty bags** | **Product stock**, each with an icon. Each has its own small form with
    today's date filled in (you can change it). **Enter** moves to the next field, then to
    Save. On save: a green "Saved" message (if it fails, for example the file is open in Excel, the entry
    stays in the form and a red message offers **Try again**), the form clears, the table updates. Mistakes are
    shown in red under the field.
  - The table of this month's and last month's entries (see **The table** below).
- **Editing an entry** (Edit in a day's drawer or in a type view): the entry opens in its own
  tab (Wheat bought, Production, or Empty bags with Sell or Discard already chosen), filled in,
  under a banner "Editing entry from <date>"; the other entry tabs are off until you save or
  cancel. Change what is wrong and press **Save changes**: a box shows each field before → after and
  saves only after **Yes, save changes**. Or press
  **Cancel** to leave it as it was. The date cannot be changed (it is shown greyed out); to
  move an entry to another day, delete it and enter it again. The same checks as a new entry
  apply, but the entry's own bags are counted back in: editing a sale of 10 bags when 5 are in
  hand allows up to 15. Old product-sold and v0.1 rows have no Edit, only Delete.
- **Gate pass** (D-051): a pass for goods leaving the mill, as on the mill's gate-pass register.
  - The form: **Gate pass no.** (the next number is filled in; you can change it, a number already used is
    refused), date, **Party name**, order no., invoice no., vehicle no., driver, broker, kanta (weighbridge)
    weight, note. Then the **Items**: item (Atta … Chokar fine, or any other goods), bags, filling (kg per bag,
    50 filled in), rate ₹ per bag (optional). Weight = bags × filling and amount = bags × rate are shown on
    each line; **Add item** adds a line, ✕ removes one. Below: total bags, weight, amount and kanta − gate pass
    weight. Party, vehicle, driver, broker and item suggest what was typed on earlier passes.
  - **Save gate pass** saves it (the same Saved / Try again as the entry forms) with a **Print** button in the
    message. If a pass sends more of a product than is in stock, a yellow note says so but it still saves.
  - The list of this month's and last month's passes, each with **Print**, **Edit** and **Delete** (all its
    items). Edit works like an entry's: the date is locked, a box shows each change before → after.
  - **Print** fills a slip (mill name, GATE PASS, number, date, party, vehicle, driver, broker, order and
    invoice no., the items with bags, filling, weight, rate and amount, totals, kanta weight and the
    difference, and lines to sign: prepared by, gate / security, driver) and opens the browser's print box;
    only the slip prints, on A4 or A5. **Settings > Printed gate pass** sets the mill name at the top and
    whether rates and amounts are printed (kept in this browser).
- **Product stock** (entry tab, D-052): the kg in hand of each product = made (Production) + corrections −
  sent out on gate passes (items whose name is a product). **Correct the stock** saves an opening stock or
  a count: kg to add per product, or with a minus to take off.
- **History**: pick a month, see its summary cards (stock and bags in hand as at the month's end)
  and its table, the same as on Entries (views, dates, drawer, Edit and Delete). Edit
  opens the entry on the Entries page.
- **Settings**: the data folder and **Change folder**, **Printed gate pass**, the **Backups** list with **Restore**, and the
  **Change log** with **Put back**.
- **Undo** (top bar): puts back the last change (add, edit, delete, restore), one step at a time.

### The table (D-043, D-044)

Above the table, the only filters:

- **Entry type**: **By day** (opens first) | **Wheat bought** | **Production** | **Empty bags** | **Gate passes**.
  This switch replaced the old entry-type dropdown.
- **Date** and **To (optional)**: pick only Date for one day, or both for a range. The dates stay
  when you change the entry type. **Clear filters** clears them.
- "Showing 3 of 31 days" (or "… entries") says how many rows
  are shown.

There are no filter boxes or menus under the column names; click a column name to sort. Numbers
are right-aligned with ₹ and Indian digit grouping; a light dash (–) means nothing or 0, the same
in every column. The bold last row is the **Total** of the rows shown.

- **By day**: one row per date, newest first. Columns in four groups: **Wheat bought** (bags, kg,
  ₹), **Production** (wheat bags, wheat kg, Atta, Maida, Maida 2nd, Suji, Dalia, Chokar, Chokar fine, total products,
  wastage kg), **Empty bags** (sold, ₹ from sales, discarded), **Gate passes** (passes, bags, kg, ₹). Click a day (or its **View**
  button) to open that day's entries in a drawer at the bottom of the screen: one small table each for Wheat bought,
  Production, Empty bags and Gate passes (and Product stock corrections, if any), with **Edit** (closes the drawer and opens the form) and **Delete**
  (asks first) on every entry.
- **Wheat bought**: one row per entry: date, bags, kg, rate ₹/kg, amount ₹, supplier, note,
  Edit / Delete.
- **Gate passes**: one row per item: date, pass no., party, item, bags, filling kg, kg, rate ₹/bag, amount ₹,
  vehicle, note, Print / Edit / Delete (Edit and Delete act on the whole pass).
- **Production**: date, wheat bags, wheat kg, Atta … Chokar fine kg, total products, wastage, yield %,
  note, Edit / Delete.
- **Empty bags**: date, action (**Sold** or **Discarded** badge), bags, rate ₹/bag, amount ₹,
  buyer, reason / note, Edit / Delete.
- Old entries (product sold, v0.1 processed/produced) are in no view and no total. If there
  are any, a note "N old entries hidden · Show" opens them in the drawer, where they can be
  deleted; a day's drawer lists that day's old entries too.

The per-day sums come from `dailySummary` in `js/calc.js` (tested with `node --test`).

## Entry rules

The rules live in `js/calc.js` (`buildEntry`), so they are tested, and the store checks
them again when it saves.

1. **Wheat bought** (`WHEAT_IN`): bags a whole number above 0; weight kg above 0. Price: choose
   **Rate per kg** or **Total price** and enter one; the other is worked out
   (total = kg × rate, or rate = total ÷ kg, 2 decimals). Supplier and note optional.
2. **Production** (`PRODUCTION`, one row per entry, normally one at the end of the day): wheat
   processed bags (whole, above 0) and kg (above 0), then kg made of Atta, Maida, Suji, Dalia,
   Chokar (each 0 or more, blank = 0, at least one above 0). The products total may not be more
   than the wheat processed kg. The form shows live: products total, wastage
   (processed − products) and yield %. If the entry uses more wheat (bags or kg) than is in stock
   it shows a yellow warning but still saves.
3. **Empty bags**: shows **Bags in hand: N** (every wheat bag processed leaves one empty bag;
   N = all processed bags − all bags sold − all bags discarded, across all months).
   - **Sell bags** (`EMPTY_BAGS_SOLD`): count whole, above 0, not more than N; price per bag or
     total; buyer optional.
   - **Discard / lost** (`EMPTY_BAGS_DISCARDED`): count whole, above 0, not more than N; reason
     optional (saved as the note, e.g. "torn").
   - With no bags in hand both are switched off, with a short explanation.
4. **Product sales are hidden for now** (D-034): there is no sales form and sales are not in the
   summaries. An old `SOLD` row in a CSV is kept, left out of every view and sum, and listed
   under "old entries hidden" above the table, marked "Product sold (hidden)". Old v0.1 `PROCESSED` / `PRODUCED` rows are treated the same way.
   Goods sent out are recorded as gate passes (rule 5).
5. **Gate pass** (`GATE_PASS`, D-051, `buildGatePass` in `js/calc.js`): pass number a whole number above 0
   and not used by another pass; party required; at least one item; each item: name required, bags whole
   above 0, filling (kg per bag) above 0, rate ₹ per bag 0 or more or blank; kanta weight 0 or more or blank.
   Weight = bags × filling; amount = bags × rate per bag; rate per kg = rate per bag ÷ filling (as the
   register's formulas). An item named like a product (any case) counts against that product's stock; other
   goods (for example cattle feed, empty bags) do not. More than in stock shows a warning but still saves.
6. **Product stock correction** (`STOCK_ADJUST`, D-052): kg per product, each a number (a minus takes off),
   at least one not 0. It changes the product stock only; it is not production.

## Where the data lives

All in the folder you opened (the browser remembers which folder, in this browser only):

| File | What |
|---|---|
| `2026-12.csv`, … | One CSV per month, one row per entry. Opens in Excel (UTF-8 with BOM, CRLF). |
| `backups/2026-12_2026-12-19_130136_add.csv` | The month file as it was just before a change (month, time, what change). The newest 30 are kept. |
| `log.csv` | The change log: one line per entry changed (time, action, entry, what changed before → after, before, after, the backup). |

Nothing is uploaded; the web page has no server. The service worker caches only the app's own
files, never the CSVs.

### Saving safely

Every add, edit, delete, undo and restore:

1. copies the month file as it is now into `backups/` (if that fails, the change is not made);
2. writes the new month to `<month>.csv.tmp`, reads it back and checks it, then replaces
   `<month>.csv` (the browser swaps the new file in only when it is complete) and checks that too,
   then removes the `.tmp`. If anything fails the old file is untouched, or the new content is
   still in the `.tmp`: nothing is lost;
3. deletes the oldest backups past 30 (only files named like backups; anything else in the folder
   is never touched);
4. adds lines to `log.csv`. If only the log fails, the entry is saved and a yellow note says so.

If the month file is open in Excel, the save fails with a clear message, the entry stays in the
form, and **Try again** saves it once Excel is closed.

### Undo, Restore, Put back

- **Undo** (top bar) puts the month back as it was before your last change; press again to go
  further back (up to 20 steps, while the page is open).
- **Settings → Backups → Restore** puts a month back as it was in that backup. The month as it is
  now is backed up first, so Restore itself can be undone.
- **Settings → Change log → Put back**: the same, using the backup made just before that change.
  It shows every change with the time and before → after, so a mistake (yours or the app's) can be
  found and put back.

### Keeping a copy elsewhere

**Settings → Change folder** picks another folder (a USB drive, or a OneDrive / Google Drive folder
that syncs to the cloud). Month files are copied there; files already there are never overwritten.

### CSV columns

Always in this order: `id, date, type, product, bags, weight_kg, rate_per_kg, amount, party, note,
created_at, atta_kg, maida_kg, suji_kg, dalia_kg, chokar_kg, updated_at, maida2_kg, chokar_fine_kg, pass_no,
vehicle, driver, order_no, invoice_no, broker, filling_kg, rate_per_bag, kanta_kg`. New columns only ever go
at the end; files from v0.2.0 (without `updated_at`) and from v2.0.x (without the v2.1.0 columns) read fine,
their rows stay as they were, and the file gains the columns when that month is next saved.
Files with or without a BOM, with CRLF or LF line ends, all read fine. Once a month is saved by v2.1.0,
open it only with v2.1.0 or later (an older open page would drop the new columns when it saves; it is offered
**Update available**).

| Column | WHEAT_IN | PRODUCTION | EMPTY_BAGS_SOLD | EMPTY_BAGS_DISCARDED | STOCK_ADJUST | GATE_PASS (one row per item) |
|---|---|---|---|---|---|---|
| `id`, `created_at` | set by the app | same | same | same | same | same (the lines of one pass share `created_at`) |
| `updated_at` | when last edited (blank if never) | same | same | same | same | same |
| `date` | `YYYY-MM-DD` | same | same | same | same | same |
| `product` | empty | empty | empty | empty (only old `SOLD` rows use it) | empty | item name |
| `bags` | bags bought | wheat bags processed | bags sold | bags discarded | empty | bags |
| `weight_kg` | kg bought | wheat kg processed | empty | empty | empty | bags × filling |
| `rate_per_kg` | ₹ per kg | empty | empty (D-028) | empty | empty | rate per bag ÷ filling |
| `amount` | ₹ total | empty | ₹ total (rate per bag = amount ÷ bags) | empty | empty | bags × rate per bag |
| `party` | supplier | empty | buyer | empty | empty | party |
| `note` | note | note | note | reason | note | note of the pass |
| `atta_kg` … `chokar_kg`, `maida2_kg`, `chokar_fine_kg` | empty | kg made of each product | empty | empty | kg to add (− takes off) | empty |
| `pass_no`, `vehicle`, `driver`, `order_no`, `invoice_no`, `broker`, `kanta_kg` | empty | empty | empty | empty | empty | the pass's own fields, on each of its lines |
| `filling_kg`, `rate_per_bag` | empty | empty | empty | empty | empty | kg per bag, ₹ per bag (blank if not given) |

If you edit a CSV by hand, keep the header row and the `YYYY-MM-DD` date format. Extra columns
you add are not kept when the app next saves that month. `samples/2026-11.csv` is a made-up example
month (placeholder names), made by `npm run samples` with the app's own entry builder. Real register
files are never committed: `.gitignore` ignores every `*.csv` outside `samples/`.

**Try with sample data (v2.1.1).** Open the app with `?sample=1` (for example
`…/mill-management-software/?sample=1`) and the start screen shows **Try with sample data**. It copies a
made-up mill's register (20 Oct to 19 Dec 2026: wheat bought, production of all 7 products, empty bags,
45 gate passes, stock corrections, `log.csv` and backups) into a folder in the browser's private storage and
opens it, so every screen works without picking a folder on the PC. Each press starts the sample again.
It is never remembered as the data folder, and Change folder never copies it into a real folder. The same
folder is in `samples/mill-sample-data.zip`. Both are made by `npm run sample-folder`
(`scripts/make-sample-folder.js`) with the app's own rules, CSV writer and store. Every name and number in
them is invented.

## For the developer

Needs Node.js 20+.

```
npm install          # only for the tests (playwright-core); the app itself needs nothing installed
npm run serve        # the app on http://127.0.0.1:8080/mill-management-software/ (this computer only)
npm test             # rules + CSV + store + site checks (node --test)
npm run e2e          # the app in headless Chromium (CHROME=/path/to/chrome; V1_DIST=<v1 build> adds the v1 -> v2 update test)
npm run precache     # after adding or removing app files: the offline file list (npm test checks it)
npm run samples      # regenerate samples/2026-11.csv
npm run sample-folder # regenerate samples/sample-folder.json and samples/mill-sample-data.zip (made-up data)
```

- There is no build step: the files in the repo are the site. GitHub Pages serves the `main` branch, root
  folder (`.nojekyll` serves the files as they are). `npm run deploy` and the `gh-pages` branch of v1 are
  no longer used (D-049).
- To release: bump the version in `js/version.js` and `package.json` (it names the service worker's
  cache), run `npm test` and `npm run e2e`, commit and push `main`. Open pages see **Update available**.
  The service worker is at the same address as v1's, so pages still on v1.0.0 are offered the new version too.
- No CDN, no web fonts from elsewhere, no remote content. The Content Security Policy allows only the
  site's own files (inline styles are allowed only because AG Grid injects its theme CSS).
- No custom CSS: only Tabler classes and AG Grid's default theme (`test/site.test.js` checks it).
- Libraries (all MIT, in `vendor/`, see `vendor/README.md`): Tabler 1.8.2, Tabler Icons 3.58.0, AG Grid
  Community 37.0.0, PapaParse 5.7.1. Dev only: playwright-core (Apache-2.0).
- The browser tests (`test/e2e/`) simulate the folder picker with the browser's private storage: open
  folder, add, edit with the before → after box, undo, restore a backup, the change log and Put back,
  reload and Continue, delete and undo, a file locked by Excel and Try again, a v1 data folder, offline,
  the update prompt, the start screen (also when the browser kept the permission), the brand link, the
  light-by-default theme, the screen checks ported from v1's render tests, and (`gatepass.e2e.js`, v2.1.0) gate
  passes (save, checks, edit, Undo, delete, locked file and Try again, print), product stock corrections, the new
  products and shares, and an old v2.0.1 month file keeping its rows.

| Path | Purpose |
|---|---|
| `index.html` | The page: top bar, start screen, the day drawer, the confirm box, messages, update prompt |
| `js/theme.js` | Sets light or the saved dark theme before the page is drawn |
| `js/app.js` | Pages (Entries, Gate pass, History, Settings), start screen, Undo, delete, restore |
| `js/forms.js`, `js/grid.js`, `js/cards.js` | The entry card and forms, the table and day drawer, the summary cards |
| `js/gatepass.js` | The Gate pass page (form, list) and the printed slip |
| `js/calc.js` | All entry rules and sums, pure JS |
| `js/csv.js`, `js/papa.js` | Month CSV text ↔ rows (PapaParse) |
| `js/store.js` | Month CSVs, safe writes, backups, undo, restore, change log (works on any folder handle) |
| `js/api.js` | Picking and remembering the folder (IndexedDB), permission, plain error messages |
| `js/pwa.js`, `sw.js`, `precache.js` | The update prompt, the offline cache and its file list |
| `js/version.js` | The version |
| `vendor/` | Tabler, Tabler Icons, AG Grid, PapaParse, with licences |
| `test/` | `node --test` tests, `test/e2e/` browser tests, `test/fixtures/v1-folder/` a made-up folder written by v1 |
| `samples/` | Made-up sample month CSV |
| `docs/` | Requirements, decision log, design notes |
