# ↻ Changed filter — edited since it was saved to the database (2026-12-30)

[Filters](list-selection-filters.md) · [sorting, ⚠ Problems only](list-state-sorting.md) · [Save to DB, the note](library-save-to-db.md) · [older files](stock-upload-old-files.md)

User: *"add filter by status - changed"*. Asked, they chose **SVG to upload**, the **SVG builder → Final artboards** and
**Upload (FTPS)**. "Changed" = the item was edited after it was last saved to the library database.

## Per tab

| Tab | Form | Changed means | Known |
|---|---|---|---|
| SVG to upload (`src/upload/`) | a value **"↻ Changed since saved to DB"** in the existing **Package** status MultiSelect (`upload-filter-status`, option `upload-filter-status-opt-changed`) | the row's note says **↻ Changed · save to DB**: `rowDbState(…) === "changed"` (`upload/editedicons.ts`), the same answer as `UploadDbNote` | 📁 Folders and 🗄 Database, once the database answered |
| Final artboards (`src/svgBuilder/`) | a **"↻ Changed only"** checkbox beside ⚠ Problems only (`builder-artboard-changed-only`) | the artboard's note says **↻ Changed · save to DB**: `artboardDbState(…) === "changed"` (`svgBuilder/artboarddbstate.ts`) | 🗄 Database only, once its icons are loaded (where `ArtboardDbNote` shows) |
| Upload (FTPS) (`src/stockupload/`) | a **"↻ Changed only"** checkbox beside ⚠ Problems only (`stock-changed-only`) | the icon was changed after the package's files were saved: the row's **↻ The icon was changed** (`ExportedItem.olderThanDrawing`, [older files](stock-upload-old-files.md)) | 🗄 Database only |

Upload (FTPS) has no "↻ Changed · save to DB" note: its rows are finished packages. Its own "changed" is the drawing
newer than the files, so that is what it filters by. Those rows are also ⚠ Problems (a subset).

- **"↻ No EPS" is not "Changed"**, and a row without the database's answer is not changed.
- **Where it cannot be known** (Final artboards and Upload (FTPS) on 📁 Folders): the box stays visible and finds
  nothing, and the empty list says why — "↻ Changed only finds artboards / packages on 🗄 Database only …". It is not
  hidden: a hidden box that still filtered would empty the list with no visible cause.
- **SVG to upload, any of the picked statuses**: "Changed" is the row's database note beside its package status
  (`inStatus` in `upload/rowlist.ts`, `UploadListRow.dbChanged`), so Stale + Changed lists either one; Invert = everything
  not changed. The note is only worked out while "Changed" is picked (`upload/dbchanged.ts` `useDbChangedTest`), and again
  when the database answers, a file name is given or a setting moves.
- **Only what waits for the user** (2027-01-01): what the app [saves by itself](library-saves-itself.md) or [makes again](library-sheets-follow.md), and sheets that miss an icon, are not
  in it. Left are files that were stopped or could not be made.
- **Final artboards**: `ArtboardFilter.changedOnly`; the rule stays pure (`ArtboardFacts.dbChanged`, `inOnlyBoxes` in
  `lib/svgBuilder/artboardfilter.ts`); `svgBuilder/artboardchanged.ts` reads the store without a hook (`savedPackageOf`), so
  the list, its header checkbox, the gestures (`rowchecks.ts`) and the stage strip agree. The list redraws when the
  database answers (`useSavedPackages` in `SvgBuilderArtboards`).
- **Upload (FTPS)**: `StockListFilter.changedOnly`, `inChanged` in `stockupload/rowlist.ts`. A factory line never keeps
  it (`lineFilter`).

## Like every filter

It combines with the other filters (AND), counts in "N of M shown" / the *shown* chip, the selection is the shown checks
(`useShownChecks`, `checkedInView`), × Clear filters / Reset filters resets it, and it is remembered in the tab's list view
(`filter.status` of `iconSplitter.upload.listView.v1`; `changedOnly` of `iconSplitter.svgBuilder.artboardsView.v1`;
`filter.changedOnly` of `iconSplitter.stockUpload.listView.v1`; anything but `true` = off). Not an undo entry. Nothing to
list → `upload-empty`, `builder-artboards-hint`, `stock-empty` say what it looks for. The box is `ui/OnlyBox.tsx`
`ChangedOnlyBox`; ⚠ Problems only uses the same `OnlyBox`.

## Tests

`changed_filter` (the three rules, parse, factory line, Folders), `upload_save_to_db`, `svg_builder_save_to_db`,
`stockupload_old_files` (the real tabs: only changed rows, selection follows, remembered, cleared, empty text),
`stockupload_ui` (Folders), `list_view_persist`, `svg_builder_artboard_filter`.
