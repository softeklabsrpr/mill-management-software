# AATA Factory: Requirements (draft v0.1)

Living document. Decisions referenced as D-xxx live in `decisions/decision-log.md`.

## 1. Problem

A flour mill owner records daily wheat intake, processing, production and sales in a CSV
today. Editing a CSV by hand is error-prone and gives no daily picture. They want a simple
screen to enter data and see daily and monthly totals.

## 2. Users

- Primary: the mill owner or an operator, on one Windows PC. *(assumption, see Q-002)*

## 3. What the user records

| Event | Fields (draft) | Ref |
|---|---|---|
| Wheat received | date, supplier?, bag/pallet count, total weight, price | D-008 |
| Wheat processed | date, bag/pallet count, weight | D-009 |
| Product made | date, product (atta/maida/suji/...), weight, bag count? | D-009 |
| Production by the hour (v3) | date, hour, wheat used kg / bags (optional), bags packed of each product (Maida IST, Maida 2nd, Suji, Suji 2nd, Choker, Choker Fine, Atta) and bag size; kg = bags × size; recovery % | D-053, D-054, D-056 |
| Product sold | date, product, weight/bag count, selling price, buyer? | D-010 |
| Empty bags sold | date, count, price? | D-011 |
| Gate pass (goods leaving the mill) | number, date, party, order no., invoice no., vehicle, driver, broker, kanta weight, note; items: item, bags, filling kg/bag, rate ₹/bag (weight and amount worked out); printed slip | D-051 |
| Product stock correction | date, bags of each product and size (opening stock or a count, ±; v2: kg per product), note | D-052, D-057 |

Fields marked `?` are not confirmed.

## 4. What the user sees

- **Today / Main tab**: entry form plus current and previous month records (D-006).
- **End-of-day summary**: wheat in vs product out, empty bags in hand (D-011).
- **History tab**: pick an older month to view (D-006).
- Basic maths: totals, cost, revenue (D-012; formulas TBD in Q-005).

## 5. Constraints

- One Windows PC, one user (D-016). Local only (D-003).
- One-click installer for the app is OK; no Python/DB/npm/runtime installs (D-002, D-017).
- Opens straight into the data; never asks for a folder on launch (D-015).
- Monthly CSV files, no database (D-005, D-018).
- Data folder can be moved to USB / another drive / cloud-synced folder; backups (D-019).
- ~50 entries/day (D-007).
- Pallet = one bag; each processed bag yields one sellable empty bag (D-014).
- Shell options: see `design/approaches.md`.

## 6. Out of scope (until decided otherwise)

- Multi-user / network sharing, cloud backup, mobile app, accounting/GST.

## 7. Open questions

See `open-questions.md`.
