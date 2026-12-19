# Mill Management Software

A simple register for a flour mill, in the browser: wheat bought, the day's production (wheat
processed and the kg made of Atta, Maida, Suji, Dalia, Chokar), and the empty wheat bags left to
sell or throw away.

**Open it:** [softeklabsrpr.github.io/mill-management-software](https://softeklabsrpr.github.io/mill-management-software/)
in **Google Chrome** or **Microsoft Edge** on a Windows computer.

Status: **v1.0.0**. A static web app (React, [Mantine](https://mantine.dev) UI kit,
[AG Grid Community](https://www.ag-grid.com) for the tables, built with Vite), hosted free on
GitHub Pages. Your data never leaves your computer: it is kept as CSV files in a folder you pick.
Works offline after the first visit. One colour scheme (indigo for actions and selection, gray for
the rest): see [docs/design/colors.md](docs/design/colors.md). Earlier versions (v0.x) were a
Windows desktop app (Electron); v1.0.0 reads their CSV files as they are (D-046).

## First use

1. Open the link above in Chrome or Edge.
2. Press **Open folder** and pick a folder for the register: an empty one to start (for example
   `Documents\Mill data`), or the folder that already has your month files (`2026-12.csv` …,
   from the desktop app: `Documents\AATA Factory\data`). Choose **Edit files** / **Allow** when
   the browser asks.
3. Next time, press **Continue with <folder>** (one click; the browser may ask Allow again).

When a new version is published, a box says **Update available** with **Reload**. The version
is shown next to the name at the top.

## Screens

Top navigation: **Entries** (opens first), **History**, **Settings**.

- **Entries**
  - **Today** cards: wheat bought (bags, kg, ₹), wheat processed (bags, kg), products made (total
    kg and per product), wastage kg and yield %, empty bags in hand, wheat stock in hand
    (bags, kg = all wheat bought − all wheat processed).
  - Three big entry tabs, stacked on the left of the form (D-042): **Wheat bought** |
    **Production** | **Empty bags**, each with an icon; the open one has a soft indigo shade and
    an indigo edge. On a narrow window they go across the top. Each has its own small form with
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
- **History**: pick a month, see its summary cards (stock and bags in hand as at the month's end)
  and its table, the same as on Entries (views, date picker, drawer, Edit and Delete). Edit
  opens the entry on the Entries page.
- **Settings**: the data folder and **Change folder**, the **Backups** list with **Restore**, and the
  **Change log** with **Put back**.
- **Undo** (top bar): puts back the last change (add, edit, delete, restore), one step at a time.

### The table (D-043, D-044)

Above the table, the only filters:

- **Entry type**: **By day** (opens first) | **Wheat bought** | **Production** | **Empty bags**.
  This switch replaced the old entry-type dropdown.
- **Date**: one day (click it twice) or a range (click the first and the last day); the ×
  clears it. The date stays when you change the entry type.
- **Clear filters** clears the date. "Showing 3 of 31 days" (or "… entries") says how many rows
  are shown.

There are no filter boxes or menus under the column names; click a column name to sort. Numbers
are right-aligned with ₹ and Indian digit grouping; a light dash (–) means nothing or 0, the same
in every column. The bold last row is the **Total** of the rows shown.

- **By day**: one row per date, newest first. Columns in three groups: **Wheat bought** (bags, kg,
  ₹), **Production** (wheat bags, wheat kg, Atta, Maida, Suji, Dalia, Chokar, total products,
  wastage kg), **Empty bags** (sold, ₹ from sales, discarded). Click a day (or its **View**
  button) to open that day's entries in a side drawer: one small table each for Wheat bought,
  Production and Empty bags, with **Edit** (closes the drawer and opens the form) and **Delete**
  (asks first) on every entry.
- **Wheat bought**: one row per entry: date, bags, kg, rate ₹/kg, amount ₹, supplier, note,
  Edit / Delete.
- **Production**: date, wheat bags, wheat kg, Atta … Chokar kg, total products, wastage, yield %,
  note, Edit / Delete.
- **Empty bags**: date, action (**Sold** or **Discarded** badge), bags, rate ₹/bag, amount ₹,
  buyer, reason / note, Edit / Delete.
- Old entries (product sold, v0.1 processed/produced) are in no view and no total. If there
  are any, a note "N old entries hidden · Show" opens them in the drawer, where they can be
  deleted; a day's drawer lists that day's old entries too.

The per-day sums come from `dailySummary` in `src/shared/calc.js` (tested with `node --test`).

## Entry rules

The rules live in `src/shared/calc.js` (`buildEntry`), so they are tested, and the store checks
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
created_at, atta_kg, maida_kg, suji_kg, dalia_kg, chokar_kg, updated_at`. New columns only ever go
at the end; files from v0.2.0 (without `updated_at`) read fine and gain the column when next saved.
Files with or without a BOM, with CRLF or LF line ends, all read fine.

| Column | WHEAT_IN | PRODUCTION | EMPTY_BAGS_SOLD | EMPTY_BAGS_DISCARDED |
|---|---|---|---|---|
| `id`, `created_at` | set by the app | same | same | same |
| `updated_at` | when last edited (blank if never) | same | same | same |
| `date` | `YYYY-MM-DD` | same | same | same |
| `product` | empty | empty | empty | empty (only old `SOLD` rows use it) |
| `bags` | bags bought | wheat bags processed | bags sold | bags discarded |
| `weight_kg` | kg bought | wheat kg processed | empty | empty |
| `rate_per_kg` | ₹ per kg | empty | empty (D-028) | empty |
| `amount` | ₹ total | empty | ₹ total (rate per bag = amount ÷ bags) | empty |
| `party` | supplier | empty | buyer | empty |
| `note` | note | note | note | reason |
| `atta_kg` … `chokar_kg` | empty | kg made of each product | empty | empty |

If you edit a CSV by hand, keep the header row and the `YYYY-MM-DD` date format. Extra columns
you add are not kept when the app next saves that month. `samples/2026-11.csv` is a made-up example
month (placeholder names), made by `npm run samples` with the app's own entry builder. Real register
files are never committed: `.gitignore` ignores every `*.csv` outside `samples/`.

## For the developer

Needs Node.js 20+.

```
npm install
npm run dev          # Vite dev server on 127.0.0.1 (service worker off)
npm test             # rules + CSV + store tests (node --test), then the screen render check (Vitest + jsdom)
npm run build        # the static site into dist/ (with sw.js)
npm run e2e          # build, then drive dist/ in headless Chromium (CHROME=/path/to/chrome)
npm run samples      # regenerate samples/2026-11.csv
npm run deploy       # build and publish to GitHub Pages (gh-pages branch)
```

- GitHub Pages serves the `gh-pages` branch (root). `npm run deploy` builds `dist/` (Vite `base`
  `/mill-management-software/`), adds `.nojekyll`, and pushes it as one new commit on `gh-pages`
  (no force push; your working tree is not touched). A GitHub Actions version is kept in
  `docs/ci/pages.yml.example` with how to turn it on.
- To release: bump `version` in `package.json` (shown in the app and used for the service worker
  cache), run `npm test`, commit and push `main`, then `npm run deploy`. Open pages see
  **Update available**.
- No CDN, no web fonts, no remote content: everything is bundled. The Content Security Policy
  allows only the site's own files (inline styles are allowed: Mantine and AG Grid inject theme CSS).
- Libraries (all MIT): React, Mantine, AG Grid Community, PapaParse, dayjs, Tabler icons.
  Dev only: Vite, Vitest, Testing Library (MIT), playwright-core (Apache-2.0), jsdom (MIT).
- The render check (`test/ui/render.test.jsx`) renders the app in jsdom with a fake `window.api`.
  The e2e test (`test/e2e/app.e2e.mjs`) simulates the folder picker with the browser's private
  storage: open folder, add, edit with the before → after box, undo, restore a backup, the change
  log, reload and Continue, delete and undo, offline, and the update prompt.

| Path | Purpose |
|---|---|
| `src/renderer/fs-api.js` | `window.api`: picking and remembering the folder (IndexedDB), permission, error messages |
| `src/renderer/store.mjs` | Month CSVs, safe writes, backups, undo, restore, change log (works on any folder handle) |
| `src/renderer/pwa.jsx`, `sw-template.js` | Service worker registration, the update prompt, the offline cache |
| `src/shared/calc.js` | All entry rules and sums, pure JS |
| `src/shared/csv.js` | Month CSV text ↔ rows (PapaParse) |
| `src/shared/sample-data.js` | Sample entries for `samples/` |
| `src/renderer/` | The React screens (`main.jsx`, `App.jsx`, `theme.js`, `pages/`, `components/`) |
| `vite.config.mjs` | Vite build, sw.js generation, Vitest setup |
| `test/` | `node --test` tests, `test/ui/` render check, `test/e2e/` browser tests |
| `samples/` | Made-up sample month CSV |
| `docs/` | Requirements, decision log, design notes |
