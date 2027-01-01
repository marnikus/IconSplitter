# SVG to upload on 🗄 Database: only from the database (2026-12-26, always since 2026-12-28)

[SVG to upload](upload.md) · [without folders](database-without-folders.md) · [Library database](library-db.md) · [Save to DB](library-save-to-db.md) · [finished files](library-db-packages.md)

User: *"in svg to upload … not mix anymore folder and Database images and take and process only icons from database only"*, then
*"in DB mode it does not use any folder any more"*. The checkbox "Only from the database" is gone: the top bar's switch is the
one choice (RULE 10). On 📁 Folders the tab works from its folder.

| What | On 🗄 Database |
|---|---|
| The list | every icon the database has, none that is only in a folder; no folder has to be open, none is read. Each row names its [group](library-db-groups.md) (`upload-group-<id>`), no path, no export folder; **Group** filter |
| Drawings | from the database, asked for when they are read: one request at once, those asked meanwhile together in the next (up to 200) |
| Status | of the finished files in the database (SVG + EPS). They count as made with the row's settings whatever formats are chosen for an export |
| An approved icon | has its finished files by itself ([rule](library-sheets-follow.md)): no "Not in DB" |
| Export, accepting a text | saves the finished files **to the database** (the same as 🗄 Save to DB); nothing is written into a folder |
| File name | made from the text by itself, the finished files follow ([rule](upload-auto-name.md)). One typed by the user is kept; the row says *↻ Changed · save to DB* until it is saved again |
| Download | from the database; a JPG is drawn when it is needed |
| Remove | the icon and its finished files leave the database ([more](remove-without-file.md)) |
| ↻ Read again | lists the database again |
| An icon approved or saved elsewhere, finished files that arrived, another database | the list is read again after a pause of 0.4 s; hidden or busy: once, afterwards. Text typed and not accepted yet stays |
| The database does not answer | an empty list and the reason — **never the folder's icons instead** |

## How

| Rule | Where |
|---|---|
| The database's icons and finished files as one in-memory folder, its rows ready-made: the tab's previews, texts and saves need not know the difference | `library/iconroot.ts` `openIconRoot`, `iconsIn`; `packageroot.ts` `addSourceFile` |
| What is read, when it is read again | `upload/onlydatabase.ts` |
| One place decides what is read; an answer that was overtaken is dropped, and the one that overtook it always shows its rows (before 2026-12-28 the list could stay empty) | `upload/loadlist.ts` `useLoadAll`, `loadChosen` |
| Every export goes through one place, which saves to the database when the tab works from it | `upload/exportactions.ts` `runExportBatch` → `dbsave.ts` `runDbSave` |

Measured on a copy of the user's database (3,181 icons, 868 packages, hidden
Chrome, 2026-12-26): the list is there after 1.0–1.6 s, longest stop 0.2 s;
Rescan 0.5 s; one icon saved in 0.6 s.

Tests: `upload_only_database`. Selectors:
[SVG to upload](../selectors/upload.md). Storage: [SVG to upload](storage/upload.md).
