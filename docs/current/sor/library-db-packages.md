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
(`{ svg, epsBase64 }`).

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

Because a JPG is never written to disk, **there is nothing to delete after an
upload**: the bytes are gone with the session.

Wiring (`stockupload/useStockUpload.ts`): on Database the remembered folder is
not restored; every scan opens the package list fresh (`openPackageRoot`). The
switch back to Folders lets the tree go and restores the folder as always. A
database that does not answer is said in the tab's toast.

## Getting packages in

`src/stockupload/StockPackagesImport.tsx` — **🗄 Import packages to database**
(`stock-import-library`, `-note`), shown on Folders when the scan lists
packages: each one's record, SVG and EPS (a sheet's `sheet.json` too), 25 per
request, with a counted bar (RULE 28) and the result beside the button. A
package with no SVG is left out and counted.

## Not done yet

- An export made while on Database is not written to the database by itself —
  import again after exporting (on Folders).
- Upload history and site statuses still live in the browser's own stores.
- Location / full paths have no meaning for a database package.
- The JPG rendering needs a real browser canvas: the tests inject the canvas
  and check the size, quality and call; the drawn pixels are not tested.

## Tests

`bridge_library_packages.test.ts` (real SQLite: keep, refuse images, replace,
revert), `library_package_root.test.ts` (the tab's scan over the tree, lazy
files, JPG rendered once, writes saved, `.tmp`, sheets),
`stockupload_database_mode.test.tsx` (import from a folder, the tab on
Database, the JPG target).
