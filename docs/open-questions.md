# Open Questions

Answered questions move into the decision log as a D-xxx entry.

| # | Question | Why it matters | Status |
|---|---|---|---|
| Q-001 | What exactly is a "pallet"? | Data model. | Answered → D-014 |
| Q-002 | One person on one PC, or several? | Locking. | Answered → D-016 |
| Q-003 | Which app shell? | Build path. | Answered → D-021 (assumes Windows 10/11) |
| Q-010 | Default data folder location, and should the app make an automatic daily backup copy? | D-019. | Open |
| Q-011 | Will the user ever open the CSVs in Excel while the app is running? | Excel locks open files; the app must handle a failed save. | Open |
| Q-004 | Full product list (atta, maida, suji, + ~3 more), and is waste/loss (choker, dust) tracked? | Needed for the yield check: wheat in vs products out. | Asked |
| Q-005 | Which business numbers matter: cost per kg, revenue, profit per day, yield %, stock in hand? | Defines the maths. | Open |
| Q-006 | Are prices per kg, per quintal, or per bag? | Calculation units. | Open |
| Q-007 | Do they track wheat stock carried over (received but not yet processed) and product stock (made but not yet sold)? | Running stock across days and months. | Open |
| Q-008 | Do entries ever need editing or deleting after saving? | Edit/delete in CSV needs care. | Open |
| Q-009 | Should it print or export a daily/monthly report? | Optional feature. | Open |
| Q-012 | The Mill-Hourly-v3 prototype also keeps **new (packing) bag stock** with reorder levels, takes bags off when packing and refuses a save when short; it has **bag types** assigned to fill weights, and **Old Bardana** grades (Grade 1, Grade 2, Damaged; receive, sell, regrade). Wanted in the app? | Not built in v3.0.0; each is a new register with its own rules and stock. | Open |
| Q-013 | Should the bag sizes of each product be editable in the app (Settings), or are they fixed in `js/products.js`? | A size not in the list cannot be entered; a size that disappears from the list is lost when an old hour is edited. | Answered → D-060, D-061 |
| Q-014 | A night shift past midnight: do the hours after 00:00 belong to the day the shift started, or to the next date? | Today the hour's own date is used; a shift report would split. | Open |
| Q-015 | Is wheat weighed per hour or once per shift? | Per-hour recovery is only meaningful with per-hour wheat; with once a shift only the day's recovery is (the app shows both). | Open |
| Q-016 | Should a products total above the wheat used block a save again (as in v2), for example per day? | Dropped in v3 (D-056) because wheat may be entered once a shift. | Open |
| Q-017 | v2 folders have product stock in kg only. Should the app ask for an opening bag count by size when a v2 folder is first opened in v3? | Bag stock by size starts at 0 until counted (D-057). | Open |
| Q-018 | Is the v3.1 product mapping right: Maida IST → Maida 1st, Suji → Suji Moti, Suji 2nd → Suji Barik, Choker → Choker Mota, Atta → Mill Atta (D-058)? | It is labels only: a wrong pair is one line in `js/products.js`, no data changes. | Asked |
| Q-019 | Should the Choker % check also watch other shares (for example Maida 1st below a floor), or warn the owner beyond the red line (a daily list of red hours)? | v3.1 checks Choker Mota + Fine only (D-059). | Open |
| Q-020 | Should a Choker % at or over the limit ask for a note (the reason) before the hour is saved? | Today it shows red and still saves. | Open |
