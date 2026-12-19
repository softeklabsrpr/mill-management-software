# Testing Plan (proposed, D-022)

> **Superseded by D-046 (v1.0.0):** the app is now a static browser web app on GitHub Pages; Electron was removed. Kept as history.

The screens are plain HTML/JS. They talk to the disk only through a small storage layer,
which has two implementations:

- **Electron storage**: the real one, reads and writes CSVs in the data folder.
- **Dev storage**: used for testing in a normal browser, backed by a tiny Node dev server
  bound to `127.0.0.1` that reads and writes CSVs in `samples/`.

## Layer 1: Logic tests (dev machine, every change)

CSV read/write, monthly file naming, day and month totals, empty-bag count, prices.
Node's built-in test runner. No browser needed. Includes a load test with ~50 entries/day
for 12 months.

## Layer 2: Screen tests in a browser (dev machine)

Run the screens with dev storage. Playwright (headless Chromium) clicks through: add
entries, check the end-of-day summary, switch months. Screenshots shared in chat for review.
The owner can also open the same page in their own browser.

## Layer 3: Real app on Windows (before handing over)

On a Windows 10/11 PC:
- `npm install` then `npm start` runs the Electron app directly (developer run).
- `npm run dist` builds the one-click installer `.exe` (electron-builder, NSIS).
- Install it, run it, check the data folder, backup, and Excel opening a CSV.

The dev machine (Amazon Linux 2, no screen) is not a reliable place to run the
Electron window itself. Building the Windows installer there would need Wine, which is
not installed. Alternative: a free GitHub Actions Windows runner builds the `.exe`.
