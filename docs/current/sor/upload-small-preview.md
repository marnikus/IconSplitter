# SVG to upload and Upload — small preview (2026-12-26)

Every row of the list side by side, for a quick check. The same sheet as [Generate SVG's](svg-small-preview.md): its bar,
navigation, selection, tools and speed rules hold here too, and it is one component. Back to [SVG to upload](upload.md),
[Upload](stock-upload.md).

## What it shows

- **▦ Small preview** after ZOOM in the pinned bar opens and closes it (also ✕ Close, Esc). One icon per row shown in the list: search,
  filters and sort apply; nothing is left out.
- The boxes have the shape of the pictures: in SVG to upload the artboard of the export settings, in Upload the shape most
  packages have. A picture of another shape lies inside its box. **Icon size** is the box's longer side, 48–800 px (quick 96 · 128 · 192 · 256 · 384 · 512).
- **SVG to upload**: the export text, exactly what the row previews and Export writes (stroke, background, padding, decorations),
  with the row's own settings. It is never the bare icon meanwhile. Dot = the package's state: green processed, yellow partial or stale, red failed,
  grey not exported, violet running.
- **Upload**: the finished SVG. The row shows the JPG made from it, ~50 times its size to read, and in 🗄 Database mode that JPG is only drawn when asked for.
  No SVG → the JPG or PNG, made small once (`SheetPicture.tsx`, 4 at a time); neither → "EPS". One dot per stock badge, in its colour. A red **!** = no stock
  gets it: a deleted icon, damaged files or not renamed (the tools say which).

## Working on it

- Pointing at an icon opens its row's buttons beside it (`UploadRowActions.tsx`, `StockRowActions.tsx`, the same components), with checkbox, state and badges.
  The dialogs open above the sheet.
- **☰ Row**, double-click or Enter closes the sheet and opens that row in the list: the fields to type in are there. Click, Ctrl / Shift + click,
  arrows, E / Q work as in the list; every bulk button of the pinned bar acts on the ticks set here.
- `iconSplitter.upload.sheet.v1` and `iconSplitter.stockUpload.sheet.v1` keep size, gap, guides and dots. Whether it is open is not kept.

## Speed

- Export texts are built one after another with a turn for the page every 8 ms (`src/lib/turns.ts`); one scrolled away before its turn is not built. 1,500 are kept.
- A drawing stays until its next one is there: a scan or another setting never blanks the sheet (`useKept.ts`).
- Building one takes half the time since [its measuring writes no path data](upload-export-speed.md#measuring-without-writing-2026-12-26); the row preview and Export gain the same.

Measured (2026-12-26, a copy of the user's folders and database, hidden Chrome without a graphics card): SVG to upload, 2,613 rows: opened 0.4 s,
180 icons at 96 px 1.7 s (3.1 s before), longest standstill 56 ms. Upload, 868 packages: opened 0.3 s, 132 at 96 px 0.3 s, all 868 at once 2.0 s.

## Owners and tests

`src/ui/sheet/*` (the shared sheet: `PreviewSheet.tsx`, `SheetBoard.tsx`, `SheetHead.tsx`, `SheetFrame.tsx`, `SheetToolbar.tsx`, `sheetstore.ts`, keys, place, hover),
`src/upload/sheet/*`, `src/stockupload/sheet/*`. Tests: `tests/upload_sheet.test.tsx`, `tests/stockupload_sheet.test.tsx`, `tests/turns.test.ts`,
`tests/svg_sheet_layout.test.ts` (boxes that are not square).
