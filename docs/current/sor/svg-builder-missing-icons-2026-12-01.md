# Finding — icons missing after Register on merged-cell sheets (2026-12-01)

Research only; no code changed for this page. Sheet examined:
`_artboard_sheets/2026-11/2026-11-22/icon-sheet_sheet_16_icons_black_purple_palette_id96462/artboard_02_gift-fulfillment`
(and its sibling `artboard_03_infrastructure-works`).

## What is on disk

- `sheet.json` (written 02:10:59, by the app: it carries `"iconOrder": "drawn"`):
  18 entries — 15 icons and 3 empty ones at list positions 0, 1 and 8.
- `export/…_v2.svg` (written 02:04:17): 15 icon groups. The export matches the
  app's state; nothing was lost at export time.
- Grid 7 × 3 with one big icon: `merges: [{ col: 0, row: 0, pick: 2 }]`.
  The cells under it are 0, 1 and 8; cell 7 gives the big icon.

## Not a collision

Both libraries were indexed (every `.svg.json` outside `export` and
`_artboard_sheets`): 6 192 pair files, 6 192 distinct ids, and no pair file with
the same relative path in both. All 15 icons of the sheet resolve to exactly
one approved pair each, all inside `Picked`. Combined folders are not the cause.

## The cause

The empty entries sit at 0, 1 and 8 — exactly the cells under the big icon. The
file the user wrote listed one entry per GRID cell (21 for 7 × 3, null under
the big icon). The app read every list as DRAWN cells (18 here), so:

1. the three nulls became three empty drawn cells at the start;
2. every icon moved three cells later, and the big cell got the wrong icon;
3. the entries for the last three cells (18, 19, 20) did not fit and were dropped
   without a message — the "3 missing";
4. after reading, the app wrote its own copy over the file, so the user's
   original list no longer exists in that folder.

Reading both forms was fixed in commit `7019bea6` (`iconorder.ts`). The two
sheets were already saved in the shifted state; the later build then wrote that
state back with `"iconOrder": "drawn"`, which keeps it as it is.

## What is still open

- **The two sheets.** Their files still hold the shifted list. Changing
  `"iconOrder"` to `"cells"` in each file and pressing Register reads them as
  written per cell: the 15 icons return to their cells and the big icon is the
  right one. The three icons of the last cells are not in any file and must be
  added again.
- **Silent drop.** A list longer than the sheet's drawn cells is cut without a
  message. Register should say how many icons did not fit.
- **Overwrite after reading.** Register rewrites a file it has just read in the
  app's form. When the reading was wrong, the user's original is gone. Keeping
  the file as read in `.removed versions` (24 h) would have preserved it.
