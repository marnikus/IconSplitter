# Library database — exported packages and the Upload tab (2026-12-18)

Parent: [library database](library-db.md) · [Upload tab](stock-upload.md) · [scan performance](scan-performance.md)

User: *"as an artboard was approved and exported it is saved in the DB as
well… Do not store images: if images are missing the app should re-render them
from the stored SVG and add all metadata as the required process, then delete
the image again… keep only SVG and EPS because they are small."*

## What a package is

One exported item (a single icon or a sheet) as the database keeps it
(`packages`, schema 3): its **export record** (`record_json`: settings, JPEG
size and quality, metadata, upload name, outputs), its **SVG code**, its **EPS**
(base64), and for a sheet its `sheet.json`. **No JPG / PNG is ever stored** —
`putPackages` refuses any field that looks like an image. Journaled like every
write (kind `package`), so a save or a removal can be reverted.

`POST /library/packages/put { items, remove? }`, `/library/packages/list`
(records and byte counts, no file content), `/library/packages/files { id }`
(`{ svg, epsBase64 }`), `/library/packages/saved` and `/texts { ids }` (what the
rows' note asks: [Save to DB](library-save-to-db.md), which also saves a package
without an export).

## The Upload tab in Database mode

The tab reads and writes everything through one folder handle. In Database mode
that handle is an in-memory tree built from the package list —
`src/library/packageroot.ts` `createPackageRoot`:

| Path | Where it comes from |
|---|---|
| `<exportDir>/export.json` | the record; a rewrite (metadata accepted, upload rename) is saved to the database |
| `<exportDir>/<name>.svg`, `.eps` | fetched from the database when first read; a rewrite is saved |
| `<exportDir>/<name>.jpg` | **rendered** from the SVG when first read (`packagejpeg.ts`: the record's own width, height, quality and background; accepted metadata embedded as an export embeds it); kept in memory for the session; rendered again after the SVG or the record changes |
| `<parent>/sheet.json` | a sheet package's sheet document |

So the tab's own scan (`discoverExportedItems`), previews, transfers and
metadata writes run unchanged. A file's size and time answer from the list:
asking for a file (a scan does, for every file) fetches nothing — content comes
only when it is read. Working files (`.tmp`) live in memory.

The folder is made again after every save. What was read and drawn of the last 200 packages stays (`PackageMemory`, 2026-12-28): only a
package that changed in the database is fetched and drawn again.

Because a JPG is never written to disk, **there is nothing to delete after an
upload**: the bytes are gone with the session.

Wiring (`stockupload/useStockUpload.ts`): on Database the remembered folder is
not restored; every scan opens the package list fresh (`openPackageRoot`). The
switch back to Folders lets the tree go and restores the folder as always. A
database that does not answer is said in the tab's toast.

## A folder opened while on Database (2026-12-22)

User: *"it not let me use folders."* The tab's scan replaced a picked folder by
the database's list at once. Now a folder the user opens is worked from:
`performChooseRoot` keeps the pick, then `workFromFolder` (`state/librarymode.ts`)
turns the switch to Folders and says so beside it (`library-mode-note`). The mode
change does not restore an earlier remembered folder over the pick, and a
database answer that arrives late is dropped. A cancelled picker changes nothing.
The SVG builder does the same **only when the database has no icons**; with
icons, its folder stays the export target.

In Database mode the folder row is replaced by `ui/DatabaseRow.tsx`
(`stock-database-row`): the database's own file, and — when it is empty — how to
go on. ＋ Add folder and FOLDERS ▾ are not offered there.

## Getting packages in

`src/stockupload/StockPackagesImport.tsx` — **🗄 Import packages to database**
(`stock-import-library`, `-note`), shown on Folders when the scan lists
packages: each one's record, SVG and EPS (a sheet's `sheet.json` too), 25 per
request, with a counted bar (RULE 28) and the result beside the button. A
package with no SVG is left out and counted.

## Exports follow by themselves (2026-12-18)

`src/library/exportsync.ts` `followExports(root, exportDirs)`: in Database mode,
after **SVG to upload** commits a package (`upload/exportactions.ts`
`applyExportResult`) and after the **SVG builder** exports artboards
(`actions/sheetexport.ts` `exportSelected`), the exported item's package is
saved — found by the Upload tab's own scan rules over ITS export folder only
(`lib/narrowroot.ts`). The result goes to the app's log.

## Upload history and site statuses (2026-12-18)

`src/library/docsync.ts`, table `documents` (schema 4, journaled): the two
stores the Upload tab keeps whole — `iconSplitter.stockUpload.batches.v1` and
`iconSplitter.stockUpload.history.v1` — are mirrored under their own keys.
A change is sent after 500 ms, only when its text differs from what was last
sent (fingerprints per database in `iconSplitter.library.docSync.v1`; another
database's copy is [joined](library-db-manage.md)). At start, and when
the switch turns to Database, the database's copy is taken **only while this
browser's copy is unchanged since the last send, or holds nothing**; history
made here since then is sent up instead — never thrown away. A third store, the
[upload factories](stock-upload-factory.md)
(`iconSplitter.stockUpload.factories.v1`), is kept in step on Folders too and
joined per factory (2026-12-22). `adopt…` in each
store parses like any read (RULE 13). `POST /library/documents/{put,get}`
accepts only the app's own store keys and valid JSON.

<a id="history-window"></a>

## The history window (2026-12-18)

`src/ui/LibraryHistoryDialog.tsx`, opened by **🕘 History** beside the switch
(`library-history-open`, Database mode only): the journal's lines, newest
first (`library-change-row-<seq>`: when, kind, the item's own name, added /
changed / removed), each with **↩ Revert** (`library-change-revert-<seq>`),
which puts that one item back to how it was before that change. The revert is a
new line (it can be reverted), the list reloads, a note says what was put back
(`library-history-note`), and the open tabs are told (`announceLibraryChanged`:
the builder and the Upload tab reload; the upload records are taken again). A
refusal is said. The list's names come from the journal (`json_extract` of the
item's label / name / stem). Test: `library_history_dialog.test.tsx`.

## Not done yet

- Two browsers that both made history since their last send: the one that
  syncs later wins that store (no merge of the two lists).
- Location / full paths have no meaning for a database package.
- The JPG rendering needs a real browser canvas: the tests inject the canvas
  and check the size, quality and call; the drawn pixels are not tested.

## Tests

`bridge_library_packages.test.ts` (real SQLite: keep, refuse images, replace,
revert), `library_package_root.test.ts` (the tab's scan over the tree, lazy
files, JPG rendered once, writes saved, `.tmp`, sheets),
`stockupload_database_mode.test.tsx` (import from a folder, the tab on
Database, the JPG target), `bridge_library_documents.test.ts`,
`library_export_doc_sync.test.ts` (an export followed; history sent, taken,
never overwritten by an empty or newer-local store).
