# Library database — design and status (2026-12-18)

[Shared shell](shared.md) · [Storage](STORAGE.md) · [Helper](bridge-helper.md) · [Scan performance](scan-performance.md)

## Why

User, 2026-12-18: *"start saving all in one place — SVG, metadata, usage — in an
SQLite database, because connecting and reconnecting to folders sometimes loses
the places it was saved. Keep the folder method; add the database as a second
option, with a global switch in the top bar."*

The browser hands a remembered folder back without read access after a reload,
and a scan of 1 280 packages costs thousands of slow folder calls. A database
**owned by the local helper** needs no browser permission and is not lost with
the browser's storage.

## Decisions (the user's answers)

1. **Where:** one SQLite file on this computer, opened by the helper
   (`tools/bridge/library/`). Default `<home>/IconSplitter/library.sqlite`;
   `--library <file>` or `ICONSPLITTER_LIBRARY` moves it. Back-up = copy the file.
2. **What goes in:** approved icons only, sheet templates, final artboards —
   all imported from the existing folders, then kept up to date.
3. **JSON files:** still written and supported. Every table also keeps the
   item's **whole document** (`*_json` columns), so nothing is missing from the
   database if a JSON file goes.
4. **Images:** never stored. A JPG/PNG a stock site needs is rendered again
   from the stored SVG for the upload and deleted afterwards; **SVG and EPS are
   kept** (small).
5. **First users:** the Upload tab and the SVG builder's icons.
6. **Folder method stays** exactly as it is; the database is opt-in
   (`state/librarymode.ts`, default `folder`).

## Tables (`db.mjs`, schema 1)

| Table | Keeps |
|---|---|
| `icons` | `id`, name, label, style, category, **`svg`**, fingerprint, version, title, description, tags; `pair_json`, `export_json`, `index_json` (whole documents); source root + path; approved / updated time |
| `icon_usage` | (`icon_id`, `artboard_id`, `at`) — which exported artboard used an icon |
| `templates` | `id`, name, folder, `json` (the whole template) |
| `artboards` | `id`, `template_id`, name, folder, `exported_at`, `upload_name`, `json` (the whole artboard, its metadata included) |
| `meta` | `schema` |

A second save of an id replaces the row (a newer approved version). Icons and
sheets are written all-or-nothing per request. Planned with stage 3:
`packages` (an exported package: its record, SVG, EPS) and `uploads` (history).

## Helper API (`routes.mjs`, same origin guard as every route)

`GET /library/status` → `{ available, path, schema, counts }` or `{ available:
false, reason }` (no SQLite in this Node, file cannot be opened).
`POST /library/icons/{put,list,svg,docs}`, `/library/templates/{put,list}`,
`/library/artboards/{put,list}` — `list` never carries SVG code; `put` of sheets
takes `remove: [ids]`. Bad input is a 400 with the reason; 64 MB per request,
so the app sends icons 50 at a time. SQLite is Node's own `node:sqlite`
(Node ≥ 22.13; no package added).

## App side

- `src/lib/library/client.ts` — the only code that talks to those routes; it
  never throws (helper down / older helper / no database = a reason).
- `src/lib/library/importplan.ts` — what one icon / template / artboard sends.
- `src/state/librarymode.ts` + `src/ui/LibraryModeSwitch.tsx` — **📁 Folders /
  🗄 Database** in the top bar (`library-mode`, `-folder`, `-database`,
  `-note`). Database turns on only while the helper answers with a database;
  otherwise the switch stays on Folders and says why. A remembered Database
  choice is checked again at start.
- `src/svgBuilder/actions/libraryimport.ts` — **🗄 Import approved to
  database** (`builder-import-library`): every approved icon of the scanned
  folder (SVG, words, pair / export / index documents, usage), then templates
  and artboards. Counted bar (RULE 28); one result message.

## Stages

| # | What | Status |
|---|---|---|
| 1 | Database, API, client, switch, import from a scanned folder | **done 2026-12-18** |
| 2 | SVG builder in Database mode: icon list, SVG code, usage, templates and artboards read from the database (no folder); template / artboard saves and exports written to it at once | next |
| 3 | An SVG approved in Generate SVG is written to the database; exported packages (`packages`: record, SVG, EPS) and upload history | planned |
| 4 | Upload tab in Database mode: lists packages from the database; a missing JPG is rendered from the stored SVG for the upload and removed after it | planned |

Until stage 2 lands, **Database mode only stores**: every list still reads the
opened folders, and the switch's note says so.

## Tests

`bridge_library_db.test.ts` (real SQLite on a temp file: round trips, replace,
remove, all-or-nothing, routes), `library_mode.test.tsx` (client answers,
import shapes, the switch), `svg_builder_library_import.test.tsx` (the import
through the builder, and the "no database" answer).
