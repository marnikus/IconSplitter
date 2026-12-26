# Library database — tables, and what belongs to what (schema 6, 2026-12-26)

[Database](library-db.md) · [Speed](library-db-speed.md) · [Packages](library-db-packages.md)

User, 2026-12-26: *"have dynamic linked sheets, so it DB has correct designed table with optimized sorting of it, and the
item rows with all versions of one icon update the final approved current icon. So the sheet artboard then has the most
actual version."*

**An icon is one row: its current approved drawing. An artboard names icons, it never copies them** — so whatever is drawn
from an artboard is drawn with the current drawings.

## Tables

| Table | Keeps | Module |
|---|---|---|
| `icons` | `id`, name, label, style, category, **`svg`**, fingerprint, version, title, description, tags; `pair_json`, `export_json`, `index_json` (whole documents); `asset_json` (the builder's own row); source root + path; approved / updated time | `icons.mjs` |
| `icon_versions` | the drawings an icon had **before** the current one, the last 20 (`iconVersions(id)`, newest first) | `links.mjs` |
| `artboard_icons` | (`icon_id`, `artboard_id`) — which icon is on which artboard, its hero icon too; asked from both sides (key + index) | `links.mjs` |
| `removed_icons` | icons that were taken out (declined, not approved any more): id, label, time. An icon that comes back leaves it | `links.mjs` |
| `icon_usage` | (`icon_id`, `artboard_id`, `at`) — which **exported** artboard counts an icon as used | `icons.mjs`, written by `sheets.mjs` |
| `templates`, `artboards` | the whole document as `json`, beside `name`, `folder`, `template_id`, `exported_at`, `upload_name` | `sheets.mjs` |
| `packages` | finished files: record, SVG, EPS, a sheet's `sheet_json` | `packages.mjs` |
| `icon_rows`, `package_rows`, `record_settings` | ready texts for the lists ([speed](library-db-speed.md)) | `icons.mjs`, `packages.mjs`, `settings.mjs` |
| `changes` | the journal ([history](library-db.md#history--every-write-can-be-undone-2026-12-18)) | `journal.mjs` |
| `meta` | `schema` | `db.mjs` |

`icon_versions`, `artboard_icons` and `removed_icons` are kept true by **triggers**, whatever writes to the file. In a trigger
the statement that fired it decides what happens to a double row, so none of them relies on `OR REPLACE` when an icon or an
artboard is put.

## Opening an older file

New tables are made, new columns added, all rows kept. Below schema 6 `linkFirst` links the artboards there are and takes the
removed icons from the journal; the lists' lines are made by `catchUp`. Rehearsed on a copy of the user's database.

## An empty cell that remembers its icon

`~empty:gone:<icon id>` in an artboard's `placedIds` is an empty cell whose icon was taken out. It still belongs to that icon
in `artboard_icons`.

Tests: `bridge_library_speed` ("icons, their earlier drawings…", the upgrade), `bridge_library_db`, `bridge_library_db2`.
