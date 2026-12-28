# The builder saves sheets, not icons — and an icon edited on a sheet (2026-12-27)

[Database](library-db.md) · [Sheets in the database](library-db-sheets.md) · [Icon's note](library-db-note.md) · [Icon editor](svg-edit-autosave.md)

User: *"in SVG builder we do not save icons! It only saves the artboards and temps … The only way it saves an icon in the SVG builder: the user edits the icon in the
sheet and saves it. Then it will be re-saved in the DB and it tells the user about it."*

## How an icon gets into the database

| Where | How |
|---|---|
| **Generate SVG** on 📁 Folders | ✓ Approve (one or many; an icon that is approved already is saved as well); a [changed approved icon](library-db-note.md#an-approved-icon-follows-its-changes) by itself |
| **Generate SVG** on 🗄 Database | an icon that is edited, or another version of it shown ([contract](svg-from-database.md)) |
| **SVG builder** on 🗄 Database | only an icon the user edits on a sheet (below) |

## 🗄 Import templates and artboards to database

`builder-import-library` (`svgBuilder/actions/libraryimport.ts`), on 📁 Folders. No folder has to be open. Templates and artboards the database does not have are copied;
those it has [stay as they are there](library-db-sheets.md). **No icon is read or sent.** The message says how many icons of the new artboards the database does not
have, and that they are approved in Generate SVG.

## An icon edited on a sheet

Double-click an icon on the sheet → the editor → **Finish**. On 🗄 Database (`svgBuilder/iconedit.ts` → `library/iconredraw.ts`):

1. `POST /library/icons/redraw { id, svg, fingerprint }` → `{ saved: 0|1 }` puts the new drawing on the icon's row: words, metadata, usage and place stay, the
   drawing before goes to [`icon_versions`](library-db-linked.md), the change is in the database's history. `0` = it does not have this icon.
2. No file is written (2026-12-28): the icon's file in a folder keeps its older drawing.
3. The builder says **"“Apple” is saved in the database — 3 artboards show the new drawing. Finished files follow by themselves"**, and
   [they do](library-sheets-follow.md).

- One undo step (`builderSvgEdit`); Undo and Redo save the other drawing in the database the same way.
- Refused: "The edited icon was not saved in the database — reason"; nothing is recorded, the editor stays open.
- The editor has no "Save changes after edit" here: each save would be a line of the history and one of the 20 kept drawings.

It went by the opened folder before: with none open the edit was lost, and a folder opened at another level has other ids.

On 📁 Folders all is as before: the icon's file is written, the database is not touched.

## Tests

`svg_builder_saves_no_icons` (real database code: import, edit, Undo, file, refusal), `svg_builder_library_import`, `svg_builder_icon_edit`, `library_databases_dialog`.
