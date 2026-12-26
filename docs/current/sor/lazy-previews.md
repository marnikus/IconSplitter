# Lazy row previews — every list tab (2026-11-06)

[Shared shell](shared.md) · [Activity bars](activity-bars.md)

A global top-bar checkbox **Lazy previews** (`lazy-previews-toggle`, stored
`iconSplitter.ui.lazyPreviews.v1`, on by default; only `off` reads as off).
While on, every row of every list is rendered (name, status, controls), but its
**preview** (image / SVG and the controls inside the preview column) waits:

- the first **20** rows (`EAGER_ROWS`) mount their preview at once;
- every later row shows an empty box of the same size (`.lazy-preview`) until
  it comes within **15** rows (`EDGE_ROWS`) of the visible area, then mounts
  its preview and **keeps** it — scrolling back never reloads or flickers;
- nothing inside a waiting preview runs, so no file is read or decoded for it.

Off, outside a list (dialogs), or in a browser without IntersectionObserver:
everything loads at once.

## Rows far from the screen (2026-12-26)

User: *"the freezing of page by rerendering is real."* Measured on the user's folder (2,952 rows of ~78 elements, all laid out
at once and again with every change):

| | before | now |
|---|---|---|
| the list appears | 3.4 s in one piece | 0.3 s |
| scroll 30 pages | frozen 30.8 s | 0.1 s |
| elements in the page | 122,904 | 8,557 |
| one layout after a small change | ~80 ms | 11 ms |

In **Selection V2, Generate SVG, SVG to upload and Upload** a row (`src/ui/rowwindow.ts` `useRowShown`) is

- a **frame** with its checkbox until it first comes within 15 rows of the visible area (the first 20 and the active one are filled at once);
- **filled** from then on: what is open or typed in it stays;
- **skipped by the browser** while it is far (`data-far` → `content-visibility: hidden` in `index.css`), at the height it had. A frame's
  height is the list's own CSS (`min-height` from the zoom).

Selection, checks, the active row, filters and bulk actions work on all rows as before: they never lived in a row's content. The browser's
own Ctrl+F finds only the rows that are near; the lists have their search field. A new list row needs: `useRowShown(ref, size, active)`,
`{shown && …}` around everything but the checkbox, and a CSS `min-height`.

## Mechanism

- `src/ui/LazyPreview.tsx`: `LazyPreview` (wraps a row's preview; `size` = the
  zoom height, `width` for wide preview columns) and `withRowIndexes(rows)`
  (each list's final row array gets its positions through a context, keys kept,
  applied after any active-row `cloneElement`).
- **One IntersectionObserver per scroll area and look-ahead** (`src/ui/nearrows.ts`; the area is looked for once per list, not per row, and what lies in a watched row takes the row's: nothing is measured), on the ancestor
  that REALLY scrolls vertically: `overflow-y: auto|scroll` **and**
  `scrollHeight > clientHeight`. A list's `.svg-panel .pair-table` has only
  `overflow-x: auto`, which computes `overflow-y: auto` too while being as tall
  as all its rows — watched there, every row counted as visible and every
  preview loaded (fixed 2026-11-06). Nothing measurable yet (a hidden tab): the
  closest `.app-main`, never the window, whose clipping would cut the
  look-ahead away. Look-ahead = 15 × (row height + 24 px), in 250 px steps so
  rows of one list share an observer. An observer with nothing left to wait for
  disconnects.
- Wrapped previews: Batch `BatchThumbInfoCell`, Selection V2 `ReviewRow`,
  Generate SVG `SvgRow`, SVG to upload `UploadRow`, Upload `StockUploadRow`;
  numbered lists: `ScanTable`, `ReviewList`, `SvgList`, `UploadList`,
  `StockUploadList`.

## Tests

`row_window.test.tsx`: frames, filling, skipping at the right height, the active row, a hidden tab, zoom, one search for the scroll area.
`lazy_previews.test.tsx`: default/stored switch, first 20 eager, same-size
waiting box, mount on near and keep, one shared observer on the list's scroll
area with a ≥ 15-row look-ahead, off loads everything, dialog/no-observer
fallback, wiring of every list and row and the top bar.
