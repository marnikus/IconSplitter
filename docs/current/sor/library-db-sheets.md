# Sheets that live in the database (schema 9, 2026-12-27)

[Database](library-db.md) · [Tables and links](library-db-linked.md) · [Save to DB](library-save-to-db.md) · [SVG builder](svg-builder.md)

User, 2026-12-26: *"convert all sheets to virtualized, linked to icons sheets, as well as the templates. All should be available in the database switch with
all the same templates and artboards, but now exists in the database only. Leave the old approach with folder to the folders switch only."*

## Two sides, each with its own templates and artboards

| | 📁 Folders | 🗄 Database |
|---|---|---|
| Lists are kept in | `iconSplitter.svgBuilder.{templates,artboards}.v1` and the folder's `sheet.json` / `template.json` | tables `templates`, `artboards` |
| An artboard's icons | ids of the opened folder | ids of the database's icons: a new approved version shows at once |
| ⇪ Export package | files into `_artboard_sheets` | the finished files into the database (= [🗄 Save to DB](library-save-to-db.md)) |
| 🗄 Save to DB, "In DB" note | not there | there |
| Register, Location, folder names, `usage.json` | as always | nothing is written into a folder |

The same artboard has the **same id on both sides** (badges, upload history and upload names hang on it), but is another document: a change on one side
never reaches the other. `svgBuilder/sheetworld.ts` says which side the lists on the screen belong to.

- **The switch** (`actions/sheetworlds.ts`): what is only on the stage is saved on its own side first; then lists and icons are exchanged **in one step**, and the
  open artboard is opened again from the other list. Nothing is sent before the database's lists are on the screen; half an answer changes nothing.
- `iconSplitter.svgBuilder.stageFrom.v1` says which side the stage came from: after a restart on the other side it is drawn anew.
- **Undo** steps of the sheets carry their side (`world: "database"`); a step of the other side is not undone here, the toast says where.
- **🗄 Import templates and artboards to database** adds those the database does not have; those it has stay as they are there. [No icon is saved](library-icon-edit.md).
- A database without any template is given the app's lists.

## Tables (`cells.mjs`, `counts.mjs`, `aliases.mjs`)

The artboard's document (`artboards.json`) is the one truth. The database itself (triggers, generated columns) makes the rest from it, so it cannot differ:

| Entity | Table / view | Keeps |
|---|---|---|
| Icon | `icons`, `icon_versions` | [its drawing, words, metadata, earlier drawings](library-db-linked.md) |
| Icon under another id | `icon_aliases` (`alias` → `icon_id`) | an id is made from the place under the opened folder; opened one level higher, the same icon had another one |
| Sheet | `artboards` | document; columns read out of it: `title`, `subtitle`, `hero_icon_id`, `created_at`, `meta_title`, `meta_description`, `meta_tags`, `meta_state` (+ `name`, `template_id`, `exported_at`, `upload_name`) |
| Cell of a sheet | `artboard_cells` (`artboard_id`, `cell`, `icon_id`) | which icon is where; −1 = the banner's icon; an empty cell has no row; asked from both sides |
| **Number of icons** (schema 9) | `artboards.icon_count`, `packages.icon_count` | see below |
| Use | `icon_usage` | one row per icon and exported sheet |
| Finished files | `packages`, `package_icons` | [SVG, EPS, record; which drawing of which icon](library-file-links.md) |

Asked when needed, stored nowhere: `artboard_icons` (icon ↔ sheet), `icon_counts` (on how many sheets, exported sheets, finished files), `artboard_overview`
(a line per sheet: words, dates, icons, missing, finished), `item_badges` and `item_uploads` (the stocks an item went to, from the app's own stores).

**Aliases**: an artboard saved with another id of an icon is kept with the icon's own; use and finished files follow; an icon that comes under an alias is no second
icon (`icons/put` answers how many it took). [Another copy of an icon gets its alias by itself](library-db-twins.md) (2026-12-30). An id that is an icon of the database itself can never be an alias.

## The number of icons (2026-12-27)

User: *"wish keep this num in BD tables so i can sort in filters by this, in Uploads and SVG builder tabs."* Both columns have an index.

- `artboards.icon_count`: the icons in the cells — no empty cell, not the banner's icon; a big icon is one. Triggers make it out of the document with every
  save, whoever writes. An icon past the drawn cells (the template's grid was made smaller) is still on the sheet and counts here; the app's row counts what is drawn.
- `packages.icon_count`: what the **finished files** show: a sheet's `sheet.json`, 1 for a single icon, NULL = a sheet without that file. Written with the save
  itself (`packageIcons`): a trigger would write the row with its whole SVG and EPS twice. It may differ from the artboard's until the sheet is saved again.
- The lists of the app count by the same rule ([Final artboards](list-selection-filters.md), [Upload](stock-upload-styles.md)), so 📁 Folders has it too.

## Opening an older file

`clearOldLinks` drops the table `artboard_icons` (now a view) and the triggers that knew no cells; `fillCellsFirst` makes the cells of the sheets there are.
Below schema 9 `countFirst` fills in the numbers (about a second for 611 artboards and 2,246 packages, once). No artboard, badge or file is changed by it.

## The user's own sheets

611 artboards and 58 templates were linked on 2026-12-26 by a script outside the app (a full backup first, compared field by field afterwards): their icons had ids of
folders opened one level higher. Finished files made from an older drawing [are made again by themselves](library-sheets-follow.md).

Tests: `bridge_library_linked_sheets`, `bridge_library_icon_counts`, `svg_builder_two_worlds`, `svg_builder_database_mode`, `svg_builder_library_import`, `svg_builder_save_to_db`.
