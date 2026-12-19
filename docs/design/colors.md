# Colours (D-049, replaces D-045)

v2.0.0 uses Tabler's own default theme and AG Grid's default Quartz theme, with no custom CSS
(`test/site.test.js` checks it), the same as the account app. Light and dark (the moon button) both come
from Tabler (`data-bs-theme`) and AG Grid (`data-ag-theme-mode`).

| Role | Tabler class | Where |
|---|---|---|
| Primary (actions, selection) | `btn-primary`, `text-primary`, active `nav-link` | Save buttons, Change folder, the open page and entry tabs, the wheat icon |
| Quiet buttons | `btn`, `btn-ghost-primary` | Undo, Restore, Put back, View, Edit |
| Card icons, product badges with kg, Sold badge | `bg-primary-lt` | summary cards, Empty bags view |
| Zero / nothing, Discarded badge, change log action | `text-secondary` dash `–`, `bg-secondary-lt` | tables, cards |
| Danger | `btn-ghost-danger`, `btn-danger`, `text-danger`, `alert-danger` | Delete, errors, "Not saved", negative wheat stock |
| Warning | `alert-warning`, `text-warning` | "Check the stock", the change-log note |
| Success | `text-success` icon | only the "Saved" / "Changes saved" / "Restored" messages |

Rules: no other hues (orange, teal, cyan, purple, pink, indigo, lime, yellow, azure); all six cards look
the same; a new screen picks from this table.
