# Library database — tables, and what belongs to what (schema 10, 2026-12-28)

[Database](library-db.md) · [Sheets in the database](library-db-sheets.md) · [Speed](library-db-speed.md) · [Packages](library-db-packages.md)

User, 2026-12-26: *"have dynamic linked sheets, so it DB has correct designed table with optimized sorting of it, and the
item rows with all versions of one icon update the final approved current icon. So the sheet artboard then has the most
actual version."*

**An icon is one row: its current approved drawing. An artboard names icons, it never copies them** — so whatever is drawn
from an artboard is drawn with the current drawings.

## Tables

| Table | Keeps | Module |
|---|---|---|
| `icons` | `id`, name, label, style, category, **`svg`**, fingerprint, version, title, description, tags; `pair_json`, `export_json`, `index_json` (whole documents); `asset_json` (the builder's own row); source root + path; **`folder`**: [where it was taken from](library-db-folder-label.md); approved / updated time | `icons.mjs` |
| `icon_versions` | the drawings an icon had **before** the current one, the last 20 (`iconVersions(id)`, newest first); [one of them can be shown again](svg-from-database.md) | `links.mjs` |
| `icon_drawings`, `icon_pictures` | [every SVG version and AI picture of an icon, taken from its files](library-db-icon-files.md) (schema 11); the pictures' bytes are in `pictures/library.sqlite` | `iconfiles.mjs`, `pictures.mjs` |
| `icon_parts_out` | [the versions and AI pictures the user took out](library-db-icon-parts.md) with 🗑 (schema 13): they stay, and are not shown | `iconparts.mjs` |
| `artboard_cells` | which icon is in which cell of which artboard, its hero icon too; view `artboard_icons` = which icon is on which artboard ([sheets](library-db-sheets.md)) | `cells.mjs` |
| `icon_aliases` | other ids of an icon (the folder was opened one level higher) | `aliases.mjs` |
| `removed_icons` | icons that were taken out ([declined](library-icon-leaves.md), not approved any more): id, label, time, declined or not. An icon that comes back leaves it | `links.mjs` |
| `package_icons` | which icon, and which drawing of it, each finished file was made from; view `package_links` ([finished files linked](library-file-links.md)) | `filelinks.mjs` |
| `icon_usage` | (`icon_id`, `artboard_id`, `at`) — which **exported** artboard counts an icon as used | `icons.mjs`, written by `sheets.mjs` |
| `templates`, `artboards` | the whole document as `json`, beside `name`, `folder`, `template_id`, `exported_at`, `upload_name` | `sheets.mjs` |
| `packages` | finished files: record, SVG, EPS, a sheet's `sheet_json` | `packages.mjs` |
| `icon_rows`, `package_rows`, `record_settings` | ready texts for the lists ([speed](library-db-speed.md)) | `icons.mjs`, `packages.mjs`, `settings.mjs` |
| `changes` | the journal ([history](library-db.md#history--every-write-can-be-undone-2026-12-18)) | `journal.mjs` |
| `meta` | `schema` | `db.mjs` |

`icon_versions`, `artboard_cells`, `package_icons` and `removed_icons` are kept true by **triggers**, whatever writes to the file. In a trigger
the statement that fired it decides what happens to a double row, so none of them relies on `OR REPLACE` when an icon or an
artboard is put.

## Opening an older file

New tables are made, new columns added, all rows kept. Below schema 6 `linkFirst` links the artboards there are and takes the
removed icons from the journal; below schema 7 `linkFilesFirst` links the finished files; below schema 8 `fillCellsFirst` makes the cells; below schema 10 the icons get their folder's label; the lists' lines are made by `catchUp`. Rehearsed on a copy of the user's database.

## A new drawing on its artboards

User: *"if in the sheet artboard is an icon I change to a new version, does it change it automatically in this sheet artboard?"* Yes, in Database
mode without a refresh:

1. The approved icon changes → it is [saved by itself](library-db-note.md) → `onLibraryChanged({ saved: [id] })`.
2. The builder (`useLibrarySource.ts` → `loadLibraryIcons`) asks `icons/list` and `icons/indexes` for **these ids** (~2 KB, not the 3.6 MB list), exchanges them in
   its library (`discoveryWith`) and forgets only their drawings (`LibraryRepository.renewed`).
3. The open stage, the artboards' pictures and the next export draw with it; the toast says on how many artboards. The artboards themselves are not written.

The **finished files** (SVG, EPS) of an artboard and of the icon alone [are made again by themselves](library-sheets-follow.md) (2026-12-27, 2026-12-28).
An icon [edited on a sheet](library-icon-edit.md) goes the same way.
On 📁 Folders the builder sees a new version after ↻ Rescan. A page follows the changes made in it; one made in another window shows after a reload.

## A removed icon on an artboard

The answer of `artboards/list` names the removed icons an artboard still has (`removed`: id → name): that artboard is
[not valid until it is fixed](svg-builder-deleted-icons.md).

Tests: `bridge_library_speed` ("icons, their earlier drawings…", the upgrade), `bridge_library_db`, `bridge_library_db2`, `svg_builder_database_mode`
("an icon with a new version…"), `svg_builder_library_source`.
