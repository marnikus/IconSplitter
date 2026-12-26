# Generate SVG — small preview (2026-12-24)

Back to the [Generate SVG contract](svg-generation.md). The same sheet in the two upload tabs: [upload-small-preview](upload-small-preview.md).

A popup to judge the finished icons **at the size they will be used in**: one big sheet, one icon per row of the list,
in the list's order. For reviewing only — nothing is composed, saved or exported from it.

## What it shows

- Opened and closed by **▦ Small preview** in the pinned bar (also ✕ Close, Esc). Not remembered over a reload.
- One icon per row: the SVG version that row shows (the chosen one, else the newest valid) — never all versions.
- Any review status **except declined**; a row without an SVG has nothing to show. The head counts both:
  "not shown: 3 declined · 1 without an SVG".
- The list's search, filters and sort apply; a queued row stays as it does in the list.
- An icon declined on the sheet leaves it; Undo brings it back.

## Looks

- **Icon size** 8–256 px (quick 16 · 24 · 32 · 48 · 64 · 96 · 128) and **gap** 0–64 px. At 100 % the icon box is exactly that many
  CSS px. `iconSplitter.svg.sheet.v1` keeps size, gap, guides and status marks.
- Background and stroke are the pinned bar's (one control each, RULE 10). The preview stroke is made thinner by *icon
  size ÷ list ZOOM*, so an icon looks as in the list, only smaller; the foot says both numbers. "default" = each file's own.
- **Guides**: every icon's box. **Status**: a dot in the colour of the status badge.

## Moving and reviewing

- The SVG builder's navigation ([stage](svg-builder-stage.md), the same hook): Ctrl + wheel at the cursor, Ctrl + Shift + wheel in steps, middle button
  pans, − % +, ⤢ fit, 1:1.
- Pointing at an icon for a moment opens its **tools** beside it: the row's own buttons (`SvgRowActions.tsx`: decisions, Regenerate, Regenerate image, Edit,
  Location, Copy, Code, Versions, Remove) with checkbox, name, style, status and version. They stay while the pointer is on them, keep their size at every zoom and are never cut off.
- Click = active, Ctrl / Shift + click = select, double-click or Enter = edit mode, ← ↑ → ↓ walk the sheet; A / D / W / G / V / Space / E / Q as in the list.
- While it is open, `visible` (select all, Shift + click, keys, review of the selection) is what the sheet shows, so a declined icon is not marked unseen.
  A tick set before stays, as with a filter — "… selected" buttons that act on every tick include it — and the head says "1 of them selected".
- Dialogs, the editor and the bar's menus lie above it; Esc closes the topmost first.

## Speed

Only icons near the view are drawn. SVG files are read 16 at a time in reading order, and one scrolled away before its turn is
not read; 4,096 texts and drawings are kept. What makes a sheet slow is not the reading but the painting — every icon that comes in repaints the sheet — so:

- icons come in groups, at most every 120 ms, the first at once (`src/lib/gather.ts`);
- covered rows are neither painted nor laid out: the mark `data-small-preview` on `.app-main` takes them out and leaves a box of their height, so the page
  keeps its scroll; closing shows the row that is active by then. Each icon is laid out alone (`contain: strict`), only marked icons have a frame;
- no `:has()` in `previewSheet.css`: it made the browser check the whole page for every icon.

Measured (2026-12-24, 1,500 rows in a real folder, hidden Chrome without a graphics card), before → after: opening at 48 px, 264 icons 3.6 s → 1.3 s; all 1,300 icons at
once, nothing read yet, 7.1 s → 2.2 s; opened again 0.5 s.

Decisions (2026-12-25, 1,500 rows, 🗄 Database, a copy of the user's database): the page froze 0.5–1.1 s for each, 2.8 s for five quick ones, now not at all (no
task over 50 ms). Two causes: all 1,500 covered rows were laid out again 12–21 times per decision, and [the hidden tabs reloaded](library-db-note.md#who-asks-again)
31.6 MB. The price: the rows are laid out once when the sheet is closed (1.5 s of layout, 0.8 s before, when the list jumps to a far row).

A scan reads again only the SVGs whose size or time changed, and those that could not be read (`svgstamps.ts` → `usesvgtext.ts` `rereadChanged`, 2026-12-25). Before, any
difference — a decision is one, and every return to the tab scans — threw away every text.

A preview is never left blank because its file became known between its drawing and its own read (`usesvgtext.ts`, 4 of 1,300 icons on a fast zoom).

## Owners and tests

`src/lib/svgsheet.ts` (cells, fit, walking, toolbar place, stroke — pure). Shared by three tabs since 2026-12-26, `src/ui/sheet/*`: `PreviewSheet.tsx` (the popup), `sheetstore.ts` (open, prefs),
`SheetHead.tsx`, `SheetBoard.tsx`, `SheetFrame.tsx` (a cell), `SheetToolbar.tsx`, `useSheetPlace.ts` (under the bar), `useSheetView.ts` (icons in view), `useSheetHover.ts`, `useSheetKeys.ts`. This tab's own,
`src/svg/sheet/*`: `SvgSheet.tsx`, `sheetrows.ts` (which rows), `SheetCell.tsx`, `SheetTools.tsx`, `svgsheetstore.ts`; `src/svg/ctx.ts` (`listed` / `visible`).
Tests: `tests/svg_sheet_layout.test.ts`, `tests/svg_sheet.test.tsx`, `tests/gather.test.ts`, `tests/svg_text_known_late.test.tsx`, `tests/svg_previews_kept.test.tsx`.
