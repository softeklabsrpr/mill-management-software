# Colours (D-045)

One small scheme: **indigo** for everything you press or pick, **slate/gray** for everything
else, and red / amber / green only where they mean something. The theme is
`src/renderer/theme.js` (Mantine `createTheme`, passed to `MantineProvider` in `Root.jsx`; the
browser preview uses the same `Root`). AG Grid gets the matching `gridTheme` from the same file.

| Role | Mantine colour / shade | Where |
|---|---|---|
| Primary (actions, selection) | `indigo`, primaryShade 7 | Save / Save changes, top nav pills (Entries / History / Settings), focus rings, links, DatePicker selected days |
| Primary button | gradient `indigo.7` → `indigo.5`, 135deg | `variant="gradient"` on Save buttons |
| Selected entry tab / switch option | `indigo.0` → white, 3px `indigo.6` left edge, `gray.9` text | vertical entry tabs, every SegmentedControl (Rate/Total, Sell/Discard, the table's Entry type) |
| Header | white, 3px `indigo.7` underline; wheat icon `indigo.7` | top bar |
| Page background | `gray.0` | body |
| Cards, boxes | white, thin `gray.3` border | summary cards, form box, drawer |
| Text | `gray.9` (dark), `dimmed` for labels | everywhere |
| Card icons, product badges with kg | `indigo` light | summary cards |
| Zero / nothing | `gray.5` dash `–`; zero product badges `gray` light | tables, cards |
| Table (AG Grid) | header `indigo.0`, hover `indigo.0`, accent `indigo.7`, borders `gray.3`, total row `indigo.0` bold | every table view |
| Empty bags Sold / Discarded badge | `indigo` light / `gray` light | Empty bags view, day drawer |
| Danger | `red` | Delete buttons, errors, "Not saved", negative wheat stock |
| Warning | `yellow` (amber) | "Check the stock" (using more wheat than in stock), preview banner |
| Success | `green` | only the "Saved" / "Changes saved" notification |

Rules:

- No orange, teal, grape or cyan anywhere (the render test checks the page's classes and inline
  styles for them).
- Gradients only from the primary hues, and subtle.
- No per-card colours: all six cards look the same.
- A new screen picks from this table; a new colour needs a decision first.
