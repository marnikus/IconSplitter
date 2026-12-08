# Rename for upload: speed, and the Upload gate

Parent: [upload file naming](upload-rename.md) · [Upload](stock-upload.md)

Owner: `src/upload/renameexport.ts` (one package on disk), `src/upload/renamebatch.ts`
(the one batch loop of all three tabs), `src/upload/renameactions.ts`,
`src/svgBuilder/actions/artboardrename.ts`, `src/stockupload/renameops.ts` (each
tab's item and its end-of-batch `flush`), `src/lib/stockupload/namegate.ts` (the
gate). Tests: `tests/upload_rename_speed.test.ts`, `tests/upload_rename_batch.test.ts`,
`tests/stockupload_name_gate.test.ts`, `tests/stockupload_ui.test.tsx`; the
metered folder is `tests/helpers/meterdir.ts`.

## The problem (2026-12-08, user)

"Renaming… should never take so long. Reduce the time spent by at least 90 %, in
every tab." 998 icons in SVG to upload took minutes. Three causes, all measured
or read in the code:

1. **Every file crossed the page five times.** A file was read, written to
   `_rename_stage.<ext>`, read back, written under the new name, read back, and
   the old one removed. One package (SVG + 2 MB JPEG + EPS + export.json) cost
   8 writes, 6.3 MB read and 4.2 MB written (`meterdir` cost 201).
2. **Work that grew with the square of the selection.** After EVERY item the
   whole saved name list was rewritten and every row showing a name woke up; SVG
   to upload also re-mapped its whole table, and SVG builder saved its whole
   artboard list.
3. **One item at a time, with a timer tick before each** (4 ms in a busy tab,
   a second in a hidden one).

## The redesign

- **Rename in place.** `renameFile`: the browser's own `handle.move(newName)` —
  no bytes pass through the page. Only when the browser cannot (or the name is
  taken) the file is copied ONCE, verified; the old file goes after export.json.
  The folder is listed once (`names`) instead of probing each name; export.json
  is one verified write, still LAST (RULE 23). An EPS is read to drop an old
  identity and rewritten only when it had one. Same package now: 1 write, 3
  moves, cost under 10 % of before (asserted).
- **Interrupted?** Files moved but export.json not yet written: running the
  rename again takes the files found under the new name as they are.
- **One batch loop** (`runRenameBatch`): 4 items at once (`RENAME_LANES`), a
  breath for the page only when 40 ms passed (the bar moves, Cancel answers),
  one failing item fails alone.
- **State applied once** (`flush`, also after a cancel): one
  `setUploadNamesBatch`, one table update (SVG to upload), one artboard-list
  save (SVG builder), one rescan (Upload). Folders resolve once per batch
  (`withDirCache`).
- A single-row rename (✎ File name) is unchanged in what it says and stores.

Not measured in a real browser: the 90 % is asserted on the metered folder and
on the counts above.

<a id="the-upload-gate"></a>

## The Upload gate (2026-12-08, user)

"Not renamed files can not be uploaded: give a warning and reject uploading it
on any stock."

- **Renamed** = the files' stem differs from the working name (`itemWorkName`:
  the record's `workName`, else its pair's name, else the stem).
- A row that is not renamed shows `stock-not-renamed-<id>` ("⚠ Not renamed for
  upload — it will not be uploaded").
- ⇪ Upload leaves such rows out for every stock (`splitByName`, before the
  metadata gate) and the confirmation names them
  (`stock-upload-skipped-not-renamed`). A selection of only such rows does not
  start: "None of the selected rows is renamed for upload…".
- The tab's own ✎ Rename for upload (`stock-rename-selected`) is the same
  shared code as in SVG to upload and SVG builder.
