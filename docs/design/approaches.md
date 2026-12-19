# App Shell: Approaches (decided: Option B, Electron, see D-021)

> **Superseded by D-046 (v1.0.0):** the app is now a static browser web app on GitHub Pages; Electron was removed. Kept as history.

Requirement recap: one Windows PC, one-click install, opens straight into the data with
no folder picking (D-015), CSV storage (D-018), data folder can live elsewhere (D-019).

In every option the **screens are plain HTML + JavaScript**. Only the thin "shell" that
reads and writes the CSV files differs. A small storage layer keeps the screens unaware of
the shell, so switching shells later is cheap.

## Option A: Tauri (recommended)

A small desktop app that uses **Microsoft Edge WebView2**, which already ships with
Windows 10/11, instead of bundling its own browser.

- Installer ~5-10 MB, installed app ~10-20 MB, ~30-60 MB RAM.
- Full file access: remembers the data folder in its own settings file.
- One-click `.exe` installer, desktop shortcut, Start-menu entry.
- Build side (ours, not the user's): Rust toolchain. Building the Windows installer from
  Linux is supported but less mature; a Windows build machine or a free CI runner is easier.

## Option B: Electron

Same idea, but bundles its own copy of Chromium.

- Installer ~80-100 MB, installed ~250 MB, ~150-250 MB RAM.
- Most widely used and documented; building a Windows installer from Linux is routine.
- Heavier than A, but fine on any PC from the last ~8 years.

## Option C: No install (Edge + browser file access) (not recommended)

A plain HTML file using Edge's folder-access feature, remembering the folder in browser storage.

- Nothing to install.
- Edge still asks "Allow access to this folder?" on each new session for a page opened from
  disk, which breaks D-015. Clearing browser data loses the remembered folder.

## Options considered and dropped

- **HTA (Windows HTML Application)**: built in, but uses the old Internet Explorer engine,
  which Microsoft is retiring.
- **PowerShell mini web server**: nothing to install, but script-execution warnings and a
  console window confuse a non-technical user.

## Data folder and backup (applies to A and B)

- Default folder: `Documents\AATA Factory\data\`, created on first run.
- **Settings → Data folder → Change** points the app at any folder: USB drive, second disk,
  or a OneDrive/Google Drive folder that syncs to the cloud automatically.
- **Backup now** button, plus an optional automatic daily copy to a second folder (Q-010).
- Files stay ordinary CSVs that open in Excel.
