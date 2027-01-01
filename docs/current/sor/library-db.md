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
   **⚙ Databases** links, makes and backs up others: [manage](library-db-manage.md).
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
7. **On 🗄 Database no folder and no JSON file is used at all** (2026-12-28): [without folders](database-without-folders.md).

## Tables

[Tables, links and icon versions](library-db-linked.md) (schema 13, `db.mjs` joins the modules), [every version and AI picture](library-db-icon-files.md), [groups](library-db-groups.md), [the database's own sheets](library-db-sheets.md), [one icon that came twice](library-db-twins.md); [why the lists answer at once](library-db-speed.md).
A second save of an id replaces its row (a newer approved version). A request is written whole or not at all. A file of an
older schema is brought up to date when it is opened; its rows are kept.

## Helper API (`routes.mjs`, same origin guard as every route)

`GET /library/status` → `{ available, path, schema, counts }` or `{ available:
false, reason }` (no SQLite in this Node, file cannot be opened).
`POST /library/icons/{put,redraw,list,saved,svg,docs,indexes,index,pairs,drawings,version}`, `/library/templates/{put,list}`,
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
  choice stays, and [is asked again](database-without-folders.md#the-switch).
- `src/svgBuilder/actions/libraryimport.ts` — **🗄 Import templates and artboards
  to database** (`builder-import-library`): those it does not have, [never an
  icon](library-icon-edit.md) (2026-12-27). Icons come from ✓ Approve.

## History — every write can be undone (2026-12-18)

User: *"history should work smooth with SQLite, able to undo any operation
that was written."* Two layers, each tested:

1. **The app's one undo timeline stays the authority.** Undo / Redo restore the
   app's state, and that state is sent to the database like any other change
   (`pushLibraryLists` for templates / artboards; announced item decisions for
   icons). Writes are whole-item upserts and removes, so re-sending a restored
   state always lands. In Database mode with no folder open, a removal and its
   Undo / Redo change the lists alone (`sheetlists.ts` `listsOnly`): a folder an
   imported item still names is left on disk.
2. **The database's own journal** (`journal.mjs`, table `changes`): for every
   item a write really changed — whoever wrote it — its "before" in `put` shape. `POST /library/changes/list` (newest first) and
   `/library/changes/revert { seq }` put a "before" back through the ordinary
   writers, so the revert is journaled too (revert of a revert = redo) and
   usage follows by itself. A save that changes nothing leaves no entry; the
   newest 2 000 entries are kept, and the newest 2 000 **removals** however much was
   changed since (2027-01-01: bulk work must not take the Undo of a decline away). It works after a restart and without the app's
   timeline. Its screen: [history window](library-db-packages.md#history-window).

Tests: `bridge_library_journal.test.ts`, `svg_builder_database_undo.test.tsx`.

## Approvals follow by themselves (stage 3, first part)

`src/library/approvalsync.ts`, mounted once in the shell: every announced item
decision (a click in any tab, an Undo, a Redo) made on 📁 Folders is followed (2026-12-28; on 🗄 Database [it is made in the database itself](svg-from-database.md)) —
**approved**: the item's icon is found by a scan of its own folder only
(`lib/narrowroot.ts`, the same rules as a full scan; [many together](folder-saving.md)) and saved whole;
**anything else**: `POST /library/icons/remove`; `declined` also takes out its finished files, an Undo brings them back ([remove without a file](remove-without-file.md)). Then `onLibraryChanged` says which icons changed; [who asks again](library-db-note.md#who-asks-again).
A refused ✓ Approve [waits on its row and is tried again](library-db-note.md#a--approve-the-database-did-not-take) (2026-12-30); nothing is ever taken from a folder by itself. Tests: `library_approval_sync.test.ts`, `library_approval_retry.test.ts`.

## Stages

| # | What | Status |
|---|---|---|
| 1 | Database, API, client, switch, import of the sheets | **done 2026-12-18** |
| 2 | SVG builder in Database mode: icon list, SVG code, usage, index, templates and artboards read from the database (no folder); every template / artboard change sent to it | **done 2026-12-18** |
| 3 | An approved SVG is written to the database by itself, its Undo removes it; exported packages (record, SVG, EPS — [packages](library-db-packages.md)) | **done 2026-12-18** (upload history: not yet) |
| 4 | Upload tab in Database mode: lists the database's packages; the JPG is rendered from the stored SVG and never written ([packages](library-db-packages.md)) | **done 2026-12-18** |

## SVG builder in Database mode (stage 2)

`src/svgBuilder/librarysource.ts` (pure) + `actions/librarysource.ts`:

- `useLibrarySource.ts`: once the start is over and the
  switch is on Database, `loadFromLibrary` asks `icons/list`, `icons/indexes`,
  `templates/list`, `artboards/list` and patches a `discovery` shaped like a
  folder scan's plus `model.libraryRepo` — an `AssetRepository` whose `readSvg`
  sends every id asked in one tick as ONE `icons/svg` request and keeps the
  answers. No folder is read; ↻ Read again reloads the database.
- The database's templates / artboards take the screen, [the folder's stay as they are](library-db-sheets.md);
  a database without a template is given the app's.
- Every change of the lists is sent after 400 ms (`pushLibraryLists`,
  `listDiff`: only new / changed items and removed ids). A refusal is said and
  retried with the next change. localStorage and the folder's files are not written.
- Back on Folders (`leaveLibrary`): the database's library is let go, the
  folder is opened and scanned again (`useBuilderBoot.ts`). Automatic register is off in Database mode.

Folder-only: 🗂 Register, 📂 Location, the icon map.

## Tests

`bridge_library_db.test.ts` (real SQLite on a temp file: round trips, replace,
remove, all-or-nothing, routes), `library_mode.test.tsx` (client answers,
import shapes, the switch), `svg_builder_library_import.test.tsx` (the import
through the builder, and the "no database" answer), `bridge_library_db2.test.ts`
(asset, usage by artboard, indexes, schema-1 upgrade), `bridge_library_speed`
([ready lists, links, schema-5 upgrade](library-db-speed.md)),
`svg_builder_library_source.test.ts` (rows → discovery, batched SVG reads,
`listDiff`), `svg_builder_database_mode.test.tsx` (the builder with no folder).
