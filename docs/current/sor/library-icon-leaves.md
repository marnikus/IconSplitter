# An icon is declined or removed: what goes with it (2026-12-28)

[Linked database](library-db-linked.md) · [Deleted icons on artboards](svg-builder-deleted-icons.md) · [Finished files linked](library-file-links.md) · [Remove without a file](remove-without-file.md)

User: *"if I remove an icon or decline it, the single artboard that includes only this icon should be removed from the DB as well. If a sheet contains
only removed and declined icons it should be removed also. If I remove / decline an icon it is removed from the sheet as well: this incomplete sheet is no
longer valid and waits until the user edits it and fills all cells."*

On 🗄 Database only. 📁 Folders works as before.

## Contract

| The icon is declined (✕, 🗑 on the stage, *Remove* in a list) | What happens |
|---|---|
| its own finished files (made in SVG to upload) | leave the database with it |
| a sheet with **no other icon** left | leaves the database, with its finished files |
| a sheet that has others | its cell is empty; the sheet **waits**: no export, no Save to DB, no upload |

- **One step** in the database (`tools/bridge/library/leaving.mjs` `takeOut`), so nothing is ever half gone. Files in the user's folders are never touched.
- "Needs review", or the approval taken back, is no refusal: only the icon leaves, its files stay and [the bar asks](library-file-links.md).
- A sheet's banner icon does not count as a cell: a declined one gives way to the first icon.
- **Undo**, or approving the icon again, brings back what left with it: files, sheets, badges, texts (`restoreRemoved`). What the user had removed by hand
  before stays removed: a removal that came with an icon is marked in the journal (`changes.cause = 'icon'`).
- The sheet that is open in the builder and already has another icon on the stage, only not saved yet, is kept.

## A waiting sheet

- Its row says "✗ 1 empty cell: “Bread” was deleted"; the red cell is on the stage. A cell that was cleared afterwards still counts: **every** cell the sheet
  draws needs an icon (`openCells`, `lib/svgBuilder/losticons.ts`). A sheet that never lost an icon may keep cells that were left empty on purpose.
- Upload: "✗ Empty cell: … fill it in the SVG builder" (`stock-declined-icon-<id>`); ⇪ Upload, the factory and ⏱ Auto upload leave it out.
- **Filled and saved** → its finished files [are made again by themselves](library-sheets-follow.md) and it can be uploaded. So are those of a sheet that is complete
  but whose files still show a declined icon.

## What the user is told

One line at the top, on every tab, for 15 s (`library/SheetNotice.tsx`, ids `sheet-notice`, `-title`, `-detail`, `-dismiss`): which sheets have an empty cell
now, which were removed, and that Undo brings everything back. It goes at once when an icon comes back.

## How

1. `library/approvalsync.ts` sends the decision: `POST /library/icons/remove { ids, declined }` → `{ removed, packages, artboards, waiting }`.
2. It announces `LibraryNews.sheets { gone, waiting, back }` (`library/iconleaves.ts`). An older helper names no sheets: then only the icon leaves.
3. The builder follows **the database's word**, not the decision (`useLibrarySource.ts` → `dropAssets`, `bringSheets`), so it cannot send a sheet that just left
   once more.
4. `package_links` marks a sheet with a taken-out icon in a cell `waits` (`filelinks.mjs`, problem kind `sheetWaits`).

## Known limits

- The journal keeps 2,000 changes: what left longer ago does not come back with an Undo.
- An icon found declined in a folder while the app looks for [old work](library-file-links.md#old-work) is only noted: its files stay and the bar asks.

## Tests

`bridge_library_leaving` (the database), `library_icon_leaves` (builder, Upload, Undo, with the real database code), `library_file_links`,
`stockupload_old_files`, `library_approval_sync`, `remove_missing_file`, `svg_builder_decline`.
