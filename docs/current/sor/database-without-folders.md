# 🗄 Database works without any folder (2026-12-28)

[Library database](library-db.md) · [groups](library-db-groups.md) · [Generate SVG from it](svg-from-database.md) · [SVG to upload](upload-only-database.md) · [folder label](library-db-folder-label.md) · [folders at start](folder-restore.md)

User: *"In DB mode it does not use any folder any more. It uses folders only in folders mode."* and *"The goal is to completely
work without any folder and cut the folders and JSON files in future. … before it we do this migration step, so I can test it."*

**On 🗄 Database no folder is opened, read or written, and no JSON file is read.** On 📁 Folders everything is as before, and
the database follows it by itself.

## Tab by tab on 🗄 Database

| Tab | What it works from |
|---|---|
| Single sheets | a picture the user drops in; it never remembered a folder |
| Batch folders, Selection V2 | nothing: they make new icons out of **pictures**, and the database keeps none. A note with **📁 Switch to Folders** (`ui/FolderOnlyTab.tsx`). A Batch started on Folders goes on behind it |
| Generate SVG | the approved icons ([contract](svg-from-database.md)): look, ✓ / ✕, versions, edit, Remove, Download |
| SVG to upload | the icons and their finished files ([contract](upload-only-database.md)) |
| SVG builder | icons, templates, artboards, usage, similarity ([stage 2](library-db.md#svg-builder-in-database-mode-stage-2)). **Icons indexing** saves into the database (`POST /library/icons/index`) |
| Upload | the finished files ([packages](library-db-packages.md)) |

In all of them: no **Open folder**, no folder path, no folder filter, no **Location**; icons are in [groups](library-db-groups.md) (2026-12-30); **↻ Read again** in place of ↻ Rescan; the row under
the buttons names the database file (`ui/DatabaseRow.tsx`). [No text names a folder](library-db-groups.md#no-folder-anywhere-on--database); a database that did not
answer yet is said so, no tab asks to open a folder.

## The switch

- Turned to 🗄 Database: what a folder showed is gone at once, a scan still under way shows nothing. Work that runs is finished on
  Folders first, then the list changes.
- Turned to 📁 Folders: the folder the tab worked in before is opened and scanned again.
- A folder is opened on 📁 Folders only. (Before, Open folder on Database turned the switch.)
- The app never turns the switch itself. A database that does not answer at start (the helper restarts, its file is missing) leaves
  🗄 Database chosen, says why, and is asked again every 5 s; then every tab reads it. (Before, the app went to 📁 Folders.)

## One gate

Every remembered folder comes from `state/tabroot.ts`. On 🗄 Database `storedRoot` and `workingRoot` answer "none" for **every** key
(also Selection's and the builder's sheets folder), and `bootTabRoot` opens nothing. Who asks all the same is named in the log:
`library / folder-not-opened`; a folder that is read all the same (a save begun on 📁 Folders) as `folder / read-on-database`. Work that needs a folder is refused with a reason (`svg/world.ts` `refusedOnDatabase`).

Still written beside the database: the helper's own safety copy of the JSON files ([kept lists](state-files.md)). The page never
asks for it on 🗄 Database.

## What goes from Folders into the database by itself

| On 📁 Folders | In the database |
|---|---|
| ✓ Approve (also many) | the icon is saved |
| an approved icon is changed | saved again after 1.2 s ([note](library-db-note.md)) |
| ✕ Decline, Remove | the icon leaves, [with what shows only it](library-icon-leaves.md); Undo brings all of it back |
| ⚠ Needs review, reset | the icon leaves; its finished files stay, 🗄 Database asks about them |

No helper: nothing is said, ✓ again saves later. The other way round nothing is written: an edit made on 🗄 Database is in the
database only, the folder's file keeps its older drawing.

## What only the files have

Icons that were never approved and removed files in the trash folders. They are not needed to work on 🗄 Database, but they
are gone when the files are deleted. The AI pictures and the earlier drawings from before the database are taken into it
since 2026-12-30 ([⇪ Import versions + AI sources](library-db-icon-files.md), and with every save).

## Tests

`database_no_folders` (every tab with remembered folders whose every call throws: none is made, also after the switch is turned),
`database_no_folder_words`, `tabroot_database_gate`, `scan_words_database`, `bridge_library_icon_history` (the index route), `icon_indexing_database`.
