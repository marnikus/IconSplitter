# SVG Builder — scan and rescan speed (2026-12-01)

Owners: `src/lib/fs.ts` (`readDirTree` `WalkOptions`), `src/upload/discovery.ts`,
`src/selection/pairstore.ts` (`loadPairFiles` handles), `src/svgBuilder/discovery.ts`,
`src/svgBuilder/scancache.ts`, `indexer/indexstore.ts`, `usagestore.ts`,
`repository.ts`, `model.ts` (`keptTexts`). Tests: `svg_builder_scan_cost`,
`svg_builder_rescan_texts`; counter: `tests/helpers/countfs.ts`.

## What a scan costs

Every folder / file call of the File System Access API crosses a process
boundary, so a scan's cost is their NUMBER. The user's library (2026-12-01):
4 855 folders, about 25 000 files outside `export`, 16 507 of them PNGs.

Before, one scan (1) asked EVERY file for its size and time — PNGs included,
which nothing in discovery measures; (2) read each icon's `export.json`,
`.index.json` and `.usage.json` by walking the path from the root again, also
for files that do not exist; (3) dropped every loaded SVG text.

## What changed

- **The walk opens only what it measures**: `readDirTree(..., { stat })` — SVGs
  (their fingerprint) and pair files (their cache key). Other files are listed
  with size 0 / time 0. Used by SVG to upload and the builder.
- **The walk hands over its handles** (`WalkHandles`: every folder — ignored
  ones too — and file by path). Pair files, index and usage files are read
  through their own handle; a file that is not there costs nothing; the
  `export` folder is known without a call.
- **Unchanged small files are not read again** (`scancache.cachedJson`): one
  call asks size + time, the text is read and parsed only when they changed.
  The handle of each `export/export.json` is kept per root.
- **Sheets keep their icons' SVG texts across a scan**: the model keeps the
  texts whose fingerprint the new scan found unchanged, and a new repository
  takes an unchanged icon's validated text from the session cache.

All caches live for the page session only, per root; a changed, new or gone
file is always noticed (its size / time, or its handle failing).

## Measured (operation counts, synthetic library of 200 icons)

| | before | after | cut |
|---|---|---|---|
| first scan | 6 503 | 1 453 | 78 % |
| rescan, nothing changed | 5 503 | 1 053 | 81 % |

The budgets are asserted in `svg_builder_scan_cost` (rescan ≤ 20 % of the old
count). These are call counts, not seconds: real time also depends on the disk
and on how many sheets are drawn afterwards.

## Not changed

A scan still lists every folder once (one call each) and asks each SVG and pair
file for its size and time — that is how a change is noticed. The other tabs'
own walks (Batch, Selection, Generate SVG, Stock upload) are as they were.
