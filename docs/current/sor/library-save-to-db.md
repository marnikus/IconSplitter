# Finished files in the database — the note and 🗄 Save to DB (2026-12-25)

Parent: [library database](library-db.md) · [packages](library-db-packages.md) · [SVG to upload](upload.md), [on 🗄 Database](upload-only-database.md) · [SVG builder](svg-builder.md)

User: *"if file in DB should be also visible in SVG to Upload and SVG builder on artboards rows"*, *"no option to save it DB without exporting.
Add option Save to DB — it save it in EPS + SVG versions. PNG is not saving and generation on fly from DB file if required."*

Generate SVG's own note ([library-db-note](library-db-note.md)) is about the **drawing**; this one is about the **finished files** (a package).

## What a row says

| Note | Meaning |
|---|---|
| **✓ In DB** (green) | the database has this item's SVG + EPS exactly as they would be made now |
| **↻ Saving by itself** | SVG to upload on 🗄 Database: an approved icon without finished files; they [are made and saved](library-sheets-follow.md) (2027-01-01) |
| **Not in DB · save** (grey) | it has no finished files of it: an artboard, an icon on 📁 Folders, or the user pressed Stop |
| **↻ Changed · save to DB** (yellow) | it has older ones: the drawing, settings, text or file name changed ([by itself](library-saves-itself.md) the app saves it; this is what the user stopped); for an artboard also its template, or a banner word. |
| **↻ Updating by itself** | an icon was drawn anew: the files [follow](library-sheets-follow.md), nothing to press |
| **✗ Missing icon · rebuild** (red) | artboards: an icon on it was removed; the click opens the sheet, its red cell takes another one |
| **↻ No EPS · save to DB** | it has the SVG only (an export with the EPS off) |
| **Saving… / Not saved — reason** | the last save of this row |

The note is a button except on "In DB"; none while the database does not answer. SVG to upload: on 📁 Folders and 🗄 Database alike. SVG builder: on 🗄 Database
only, once the icons are loaded — the database's artboards are [its own](library-db-sheets.md), and one of a folder with the same id would be saved over them. SVG to upload: `upload-db-{id}` in the Package cell. SVG builder: `builder-db-{id}` on the artboard row.
Only the rows that say ↻ Changed: the [Changed filter](list-changed-filter.md) (2026-12-30).

## 🗄 Save to DB

`upload-save-db` (after ⇪ Export selected: the checked icons) and `builder-save-db` (after ⇪ Export package: the checked artboards, else the open one; no
folder has to be open). What is "In DB" already is left alone. A counted bar with Cancel (`upload-database-*`, `builder-export-*`); one line at the end.

- **Always SVG + EPS**, whatever the export settings tick; everything else follows them. An item is saved whole or not at all: an EPS that
  cannot be made is the reason on the row (a sheet with words needs "Expand text to fills" for the built-in EPS).
- Nothing is written into a folder and no AI request is made. For an artboard this **is** the export on 🗄 Database: ⇪ Export package does the same, the
  export date is noted and the use of its icons counted (`noteFinished`).
- **No picture is stored.** The record promises a JPG (`outputs.jpg` with 0 bytes, `jpeg` = its size); the Upload tab draws it from the SVG when it is shown
  or sent (`packagejpeg.ts`). An artboard gets one too — a JPG, which every stock takes (`library/sheetpicture.ts`), also when a folder's package is imported.
- Icons without accepted metadata are saved and counted in the closing line; the Upload tab says what they lack.
- An artboard takes about 1 MB in the database, and as much again in [its change history](library-db.md).

## How it knows

`POST /library/packages/saved { ids? }` → per item: when, name, EPS yes/no, source (path, version, hash), settings and metadata fingerprints, `sheetState`.
No file is read for it: the time comes from an index, the rest from the record, kept in memory until the item is saved again (870 icons: 120 ms once, then 1 ms).
`/library/packages/list` reads no file either (`octet_length`), except a sheet's `sheet.json`: 100 artboards 0.1 s (before: 1 s).

- **Icons** (`upload/dbstate.ts`): the questions `staleOf` asks of the folder's record, plus the name. "a-b" and "a_b" are one name; a name the export folder had to cut is the same name.
- **Artboards** (`lib/svgBuilder/sheetstate.ts`): one key of look, cells, icon versions and captions, words, wanted file name and how the files are made —
  not the picture's size, the row's own name, or that it was exported. Exports and saves write it into the record (`sheetState`). A record without it says "Changed".
- Asked when a tab opens or is come back to, when the switch turns, after an import or revert (not for [an icon](library-db-note.md#who-asks-again)); after a save only for what was saved (`library/packagenotes.ts`).

Texts (title, keywords) that only the database still has come back to their rows and are used by the save (`upload/dbtexts.ts`: the app keeps the last 512 itself).
The Upload tab on 🗄 Database lists new packages by itself, 1.5 s after the last one arrives; the top bar's counts follow.

## Fixed with it

- An artboard's **first** export did not reach the database: its folder was looked up before the store knew it (`sheetexport.ts` now hands over the folders it wrote).
- Half an answer (templates yes, artboards no) emptied the builder's artboard list; now nothing is taken over. Artboards are sent before their templates, so a
  refusal between the two cannot leave a database whose empty list wins at the next start (`actions/librarysource.ts`).
- Packages that lie in one export folder were listed as one; each has its own place in the database's tree (`packageroot.ts` `placeOf`).

## Owners and tests

`src/library/`: `packagenotes.ts` (answers), `usePackageNotes.ts` (when), `PackageNote.tsx`, `SaveToDbButton.tsx`, `saveitems.ts` (the run), `sheetpicture.ts`.
`src/upload/`: `dbsave.ts`, `dbpackage.ts` (the export's own stages without a folder), `dbstate.ts`, `dbtexts.ts`, `exportargs.ts`, `UploadDbNote.tsx`.
`src/svgBuilder/`: `actions/sheetdbsave.ts`, `actions/sheetmake.ts` (shared with the export), `artboarddbstate.ts`, `ArtboardDbNote.tsx`. Helper: `library/packages.mjs`.
Tests: `upload_save_to_db`, `upload_db_state`, `svg_builder_save_to_db`, `library_package_notes`, `library_package_root`, `bridge_library_saved_packages`, `svg_builder_database_mode`.
