# Decision Log

Each decision gets a number and never gets renumbered. If a decision changes,
add a new one that says which number it replaces.

Status values: **Decided** (owner said so), **Proposed** (suggested, awaiting owner), **Replaced**.

| # | Date | Decision | Source | Status |
|---|---|---|---|---|
| D-001 | 2026-12-05 | Project name is **AATA Factory**; it lives in its own workspace folder `aata-factory/`. | Owner | Decided |
| D-002 | 2026-12-05 | Must run on a Windows PC with **no installs**: no Python, no database, no npm/Node. | Owner | Decided |
| D-003 | 2026-12-05 | **Local only.** No cloud, no internet dependency. | Owner | Decided |
| D-004 | 2026-12-05 | The user works through an **HTML view**, not by editing CSV by hand. React is acceptable only if it needs no npm/build step. | Owner | Decided |
| D-005 | 2026-12-05 | Data is stored as **CSV, one file per month**, in a `data/` folder. | Owner | Decided |
| D-006 | 2026-12-05 | **Main tab** shows the current month plus the previous month. A **second tab** shows older months. | Owner | Decided |
| D-007 | 2026-12-05 | Design for about **50 entries per day** (~1,500 per month, ~18,000 per year). | Owner | Decided |
| D-008 | 2026-12-05 | Track **wheat received**: count of pallets/bags, weight, and purchase price. | Owner | Decided |
| D-009 | 2026-12-05 | Track **wheat processed** (count and weight) and the **products made** from it: atta, maida, suji and others (about six products in total). | Owner | Decided |
| D-010 | 2026-12-05 | Track **sales** of products with the selling price. | Owner | Decided |
| D-011 | 2026-12-05 | **End-of-day summary**: input vs output, and the number of **empty bags (polythene)** left that can be sold. | Owner | Decided |
| D-012 | 2026-12-05 | Basic business maths is in scope (totals, costs, revenue). Exact formulas to be agreed. | Owner | Decided |
| D-013 | 2026-12-05 | Process: **agree the requirements first**, then design, then build. | Owner | Decided |
| D-014 | 2026-12-05 | A **pallet = one bag** in which wheat arrives. Each bag emptied into processing becomes one **empty polythene bag** that can be sold. (Answers Q-001.) | Owner | Decided |
| D-015 | 2026-12-05 | The app must **find and maintain the CSVs automatically**. The user must **not** pick a folder each time it opens. Rules out a plain HTML file opened in the browser. | Owner | Decided |
| D-016 | 2026-12-05 | Runs on **one single Windows PC**, one user at a time. No multi-PC sharing or locking needed. (Answers Q-002.) | Owner | Decided |
| D-017 | 2026-12-05 | A **one-click installer** for the app itself is acceptable (e.g. Electron or similar). User is not tech-savvy. Refines D-002: still no Python, database, npm or other runtime for the user to install. | Owner | Decided (refines D-002) |
| D-018 | 2026-12-05 | **No database.** CSV stays the storage format because the user finds it easy to maintain. | Owner | Decided |
| D-019 | 2026-12-05 | The user must be able to **keep the data somewhere else** (another drive, USB, cloud-synced folder) so data is not lost. | Owner | Decided |
| D-020 | 2026-12-05 | **Personal project**, not Amazon. Use public open-source tools only; no Amazon internal tools, docs or compliance. | Owner | Decided |
| D-021 | 2026-12-05 | App shell is **Electron** (one-click Windows installer). Chosen over Tauri for easier, well-trodden build. Screens stay plain HTML/JS behind a small storage layer. (Answers Q-003.) | Owner | Decided |
| D-022 | 2026-12-05 | **Three-layer testing**: logic tests in Node, screen tests in a browser via a dev storage layer + Playwright, final check of the real Electron app and installer on a Windows PC. See `design/testing.md`. | Bot | Proposed |
| D-023 | 2026-12-05 | **Build now, refine iteratively.** Owner asked for a first complete working project; remaining open questions get sensible defaults (D-026) and are revisited later. Replaces the spec-first gate in D-013. | Owner | Decided (replaces D-013) |
| D-024 | 2026-12-05 | **Minimal scope**: record inputs (wheat in), outputs (processed, products made, sales, empty-bag sales) and a very small daily/monthly summary. Nothing fancy. | Owner | Decided |
| D-025 | 2026-12-05 | **No hand-written CSV code.** Reading and writing CSV uses the PapaParse library from npm. | Owner | Decided |
| D-026 | 2026-12-05 | Defaults until revisited: products Atta, Maida, Suji, Dalia, Chokar (editable later); prices in ₹ per kg; wastage = processed kg − produced kg (shown, not entered); entries can be deleted; data folder `Documents\AATA Factory\data`. | Bot | Proposed (defaults) |
| D-027 | 2026-12-05 | Testing plan D-022 accepted in minimal form: unit tests for the sums; real app check on a Windows PC. | Owner (via D-023) | Decided |
| D-028 | 2026-12-05 | **Empty bags sold**: the form asks for bag count and rate per bag; the CSV stores `bags` and `amount` (= bags × rate per bag), and leaves `rate_per_kg` blank so no column is mislabelled. Rate per bag = amount ÷ bags. | Bot | Decided |
| D-029 | 2026-12-05 | Screens move to **React** (built with Vite; build tools only on the developer machine) with a polished UI component library. Plain HTML/JS screens are replaced. Refines D-004. | Owner | Decided |
| D-030 | 2026-12-05 | Keep an **Excel-like grid** for viewing entries, using a proper data-grid library. | Owner | Decided |
| D-031 | 2026-12-05 | **Entry types are separate tabs** (not a type dropdown): Wheat bought, Production, Empty bags. | Owner | Decided |
| D-032 | 2026-12-05 | **Wheat bought checks**: bags > 0, weight > 0; price is either rate per kg or total order price (one is required, the other is worked out). Supplier optional. | Owner | Decided |
| D-033 | 2026-12-05 | **Production is one end-of-day entry**: wheat processed (bags, kg) plus kg made of each product (Atta, Maida, Suji, Dalia, Chokar) in a single form and a single CSV row. Replaces the separate PROCESSED and PRODUCED entries. | Owner | Decided |
| D-034 | 2026-12-05 | **Product sales are hidden for now.** | Owner | Decided |
| D-035 | 2026-12-05 | **Empty bags**: show bags in hand (processed bags − sold − discarded/lost). Two actions: **Sell bags** and **Discard / lost bags**. Count must be > 0 and cannot exceed bags in hand. | Owner | Decided |
| D-036 | 2026-12-05 | **CSV for the v0.2 types**: new columns `atta_kg, maida_kg, suji_kg, dalia_kg, chokar_kg` go at the end (existing column positions never move) and are filled only on PRODUCTION rows. Wheat bought keeps both `rate_per_kg` and `amount` (the one not entered is worked out). The discard reason is saved in `note`. Bags in hand and wheat stock count every saved row across all months. Old `SOLD`, `PROCESSED`, `PRODUCED` rows show in the grid but are left out of every sum; new `SOLD` entries are refused. | Bot | Proposed |
| D-037 | 2026-12-05 | **Preview seed is relative to today**: the browser preview loads `samples/2026-11.csv` and makes the last 5 days up to today in the browser with the app's own entry builder, so its Today cards always show numbers. No separate preview CSV is kept. | Bot | Proposed |
| D-038 | 2026-12-05 | **Past entries can be edited**: Edit on a grid row opens that entry in its own form, prefilled; Save rewrites that row in its month file (same id) with the same checks as a new entry. | Owner | Decided |
| D-039 | 2026-12-05 | **Grid filters**: the Entries grid (this month + last month) gets a date picker (filter to a day) and an entry-type dropdown above it, both optional and clearable; History gets the same. | Owner | Decided |
| D-040 | 2026-12-05 | **Edit keeps the date**: when editing a past entry the date cannot be changed; quantities, prices, party and note can. The row is rewritten in place in its own month file (no moving between months). Refines D-038. | Owner | Decided (refines D-038) |
| D-041 | 2026-12-05 | **`updated_at` column**: an edited entry records when it was last changed in a new last CSV column `updated_at` (empty until edited); existing columns never move (as D-036). | Bot | Proposed |
| D-042 | 2026-12-05 | **Entry tabs are vertical** (Wheat bought / Production / Empty bags stacked on the left of the form). The strong blue-cyan gradient is removed; the selected tab and switch options use a soft light gradient with a coloured edge. Replaces the styling in e183e55. | Owner | Decided |
| D-043 | 2026-12-05 | **Table redesign**: default "By day" view, one row per date with grouped columns (Wheat bought: bags, kg, ₹; Production: wheat bags/kg, Atta..Chokar, wastage; Empty bags: sold, ₹, discarded); clicking a day shows that day's entries with Edit/Delete. Plus one view per type (Wheat bought, Production, Empty bags) showing only that type's columns. Filters (D-039) stay. | Owner (asked) / Bot (design) | Decided |
| D-044 | 2026-12-05 | **No column filters in the tables**: the filter boxes and menus under the column headers are removed; the only filters are the date picker and the entry-type choice above the table. Sorting by header stays. Refines D-039/D-043. | Owner | Decided |
| D-045 | 2026-12-05 | **One colour scheme**: primary indigo for all actions and selections (Save, top nav, selected entry tab, switches), subtle indigo-only gradients; slate/gray neutrals; all summary cards look the same (no per-card colours); red/amber/green only for meaning (delete/errors, warnings, "Saved"). Palette in docs/design/colors.md. Refines D-042 gradient. | Owner (asked) / Bot (palette) | Decided |
| D-046 | 2026-12-19 | **Browser app, no EXE.** The app becomes a static web app (Vite build, GitHub Pages, public repo `softeklabsrpr/mill-management-software`), named **Mill Management Software**. Electron, the installer and the IPC layer are removed. Data stays as the same month CSVs in a folder the user picks once (File System Access API, Chrome/Edge; the folder is remembered in IndexedDB, one click to continue). Replaces D-017/D-021 and the startup part of D-015 (one click per visit instead of none). | Owner | Decided |
| D-047 | 2026-12-19 | **Forgiving saves**: every change backs up the month file into `backups/` first (newest 30 kept), writes via a verified `.tmp`, and is logged in `log.csv` (before → after, with its backup). Undo for the last changes, Restore from any backup, Put back from the change log, a before → after confirm before an edit is saved, and Try again on a failed save. | Owner | Decided |
| D-048 | 2026-12-19 | **Offline and updates**: a service worker caches the app's own files (never the CSVs); a new version shows "Update available — Reload"; the version is shown in the header. | Owner | Decided |
| D-049 | 2026-12-19 | **v2.0.0: the account app's UI stack.** The screens are rebuilt on vendored Tabler + Tabler Icons + AG Grid Community (default Quartz theme) + PapaParse, plain ES modules, no build step, no custom CSS; React, Mantine, Vite, dayjs are removed. Pages and entry types are **horizontal tabs** (replaces D-042's vertical tabs); one calm scheme: Tabler primary blue + grays, green/red only for success/errors (replaces D-045's indigo palette). The date filter is Date + To (optional) inputs. GitHub Pages serves `main` / root; `npm run deploy` and `gh-pages` are retired. Rules, CSV format, storage, backups, log, undo, offline and update prompt are unchanged; the service worker keeps v1's address and cache prefix so v1 pages get the update. | Owner (asked) / Bot (design) | Decided |
