# Selectors — Upload factory

Behavior: [Upload factory](../sor/stock-upload-factory.md) · Main Upload controls: [Stock Upload selectors](stock-upload.md).

## Window
- `stock-factory-open` — **🏭 Factory** in the bulk bar (`stock-bulk-right`), right before `stock-upload-start`.
- `stock-factory-backdrop`, `stock-factory-dialog`, `stock-factory-close` — the window; while a factory is edited neither the backdrop nor Escape closes it.
- `stock-factory-stock` — stock picker with the number of factories per stock; `stock-factory-new` — **＋ New factory** for it; `stock-factory-empty` — no factory yet.
- `stock-factory-note` — result of the last action or what must be corrected; `stock-factory-undo` — Undo beside "Removed …"; `stock-factory-saved` — where the factories are kept (browser / database, or why not the database).

## One factory
- `stock-factory-<id>` — its card; `stock-factory-run-<id>` — **▶ Run**; `stock-factory-sum-<id>` — what ▶ Run sends; `stock-factory-why-<id>` — why it cannot run now.
- `stock-factory-edit-<id>`, `stock-factory-duplicate-<id>` — opens a copy in the editor, `stock-factory-copy-<id>` (select: the stock to copy to), `stock-factory-remove-<id>`.

## Editor
- `stock-factory-editor`, `stock-factory-name`, `stock-factory-rule` (the built-in "not on this stock yet"), `stock-factory-add-line`, `stock-factory-add-current` (a line from the list's Find & filter), `stock-factory-back`, `stock-factory-save`.
- `factory-line-<n>` (from 0), `factory-line-<n>-ready` (live preview), `factory-line-<n>-drag` (the handle), `-up`, `-down`, `-duplicate`, `-remove`. While one is dragged: `.is-dragged` on it, `.is-drop-before` / `.is-drop-after` where it lands.
- `factory-line-<n>-kind`, `-style`, `-badge`, `-format` — `MultiSelect` controls with the shared `-menu`, `-opt-<value>`, `-invert` parts; `factory-line-<n>-search`, `factory-line-<n>-count`.
