# SVG to upload — ☑ Only from the database (2026-12-26)

[SVG to upload](upload.md) · [Library database](library-db.md) · [Save to DB](library-save-to-db.md) · [finished files](library-db-packages.md)

User: *"in svg to upload add option that if database selected than it not mix
anymore folder and Database images and take and process only icons from database
only … checkbox control process only database files"*.

A checkbox beside **Open folder** and **↻ Rescan**, on 🗄 Database only (on
📁 Folders the tab always works from its folder). It is remembered.

## Ticked

| What | Now |
|---|---|
| The list | every icon the database has, also one whose file is in no folder; none that is only in the folder. No folder has to be open, none is read |
| Drawings | from the database, asked for when they are read: one request at once, those asked meanwhile together in the next (up to 200) |
| Status | of the finished files in the database (SVG + EPS). They count as made with the row's settings whatever formats are chosen for an export |
| Export, accepting a text | saves the finished files **to the database** (the same as 🗄 Save to DB); nothing is written into the folder |
| File name | the name is kept; the row says *↻ Changed · save to DB* until it is saved again. No file is renamed |
| Download | from the database; a JPG is drawn when it is needed |
| Remove, Location | the real folder, as always ([remove without the file](remove-without-file.md)) |
| ↻ Rescan | lists the database again |
| An icon approved or saved elsewhere, finished files that arrived, another database | the list is read again after a pause of 0.4 s; hidden or busy: once, afterwards |
| The database does not answer | an empty list and the reason — **never the folder's icons instead** |

Unticked, or on 📁 Folders: the folder's list again. **Open folder** unticks it:
who opens a folder wants to work from it.

## How

| Rule | Where |
|---|---|
| The database's icons and finished files as one in-memory folder, its rows ready-made: the tab's previews, texts and saves need not know the difference | `library/iconroot.ts` `openIconRoot`, `iconsIn`; `packageroot.ts` `addSourceFile` |
| The choice, when it counts, when the list is read again | `upload/onlydatabase.ts` |
| One place decides what is read; an answer that was overtaken is dropped | `upload/loadlist.ts` `useLoadAll`, `loadChosen` |
| Every export goes through one place, which saves to the database when the tab works from it | `upload/exportactions.ts` `runExportBatch` → `dbsave.ts` `runDbSave` |

Measured on a copy of the user's database (3,181 icons, 868 packages, hidden
Chrome, 2026-12-26): the list is there after 1.0–1.6 s, longest stop 0.2 s;
Rescan 0.5 s; one icon saved in 0.6 s.

Tests: `upload_only_database`. Selector: `upload-only-db`
([selectors](../selectors/upload.md)). Storage: [SVG to upload](storage/upload.md).
