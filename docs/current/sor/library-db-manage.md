# Library database — choosing, making and keeping databases (2026-12-22)

Parent: [library database](library-db.md) · [packages](library-db-packages.md) · [helper](bridge-helper.md)

User: *"it can not find the database. Add a path for the database so the user can
link it; also say where to find it, how to build a new one and manage others."*
The database was there and empty: nothing said so, and nothing said where.

## The window

**⚙ Databases** (`library-databases-open`) sits beside the switch, on Folders and
on Database: `src/ui/LibraryDatabasesDialog.tsx`.

| Part | Test ids |
|---|---|
| In use now: full path, what it holds, size; 📂 Show in Explorer, 💾 Back up now | `library-db-current`, `-show`, `-backup` |
| The folders whose [JSON files](state-files.md) are kept, "Put N files back" | `library-files`, `library-files-row-<k>`, `library-files-restore-<k>`, `library-files-note` |
| How to fill a database (sheets, packages, icons by ✓ Approve) | `library-db-help` |
| Link a database: a pasted full path (quotes allowed; a folder means its `library.sqlite`) | `library-db-link-path`, `library-db-link` |
| New database: a name (default folder) or a full path | `library-db-new-name`, `library-db-create` |
| Other databases: Use, Show, ✕ Off the list | `library-db-row-<k>`, `-use-`, `-show-`, `-forget-<k>` |

Choosing a database never changes the Folders / Database switch. A browser file
picker does not give a page a full path, so linking is a pasted path.

## The helper (`tools/bridge/library/databases.mjs`)

`GET /library/databases`; `POST /library/databases/{use,create,forget} { path }`
(each answers the new list); `POST /library/databases/backup` → `{ file }`.

- **Which one:** `--library` / `ICONSPLITTER_LIBRARY` for that run, else the kept
  choice, else `<home>/IconSplitter/library.sqlite`. The choice and the linked
  paths are in `<home>/IconSplitter/databases.json` (`--library-settings` moves it).
- **Listed:** the current one, every database file in the default folder, the
  linked ones. The disk is not searched.
- **Linking never creates, creating never overwrites.** A file is read READ-ONLY
  first (`inspect`): another program's database, a newer schema, a missing file, a
  network path or another file type is refused, and the current one stays in use.
- A remembered file that is gone is answered as `available: false` with its path —
  an empty one is never made in its place. Only the default file (and a
  `--library` file) is made when it is missing.
- A write that was on its way during a switch gets a 409: it lands in neither.
- No route deletes a database file.

## A switch loses nothing (`src/library/switchdb.ts`)

1. Refused while an upload, an import or a run is going (`lib/runbusy`; both
   imports report themselves as `library-import`).
2. On Database, the upload records and the builder's templates / artboards are
   sent to the current database first (`beforeDatabaseSwitch`); a refusal keeps
   the app where it is.
3. After it, the upload history and site statuses are **joined** with the new
   database's (`docsync.ts`: "last sent" is remembered per database): every
   upload stays known; per item and site the later one counts.
4. The open tabs load again. A database with no template yet gets the app's
   templates and artboards; one with templates replaces the app's lists.

Since 2026-12-24 the app's own state (settings, presets, histories) moves too, on Folders as well, and the page
loads again: [state database](state-database.md).

For icons, templates and artboards this holds on Database. On Folders none are sent, so import before turning to a
database that already has templates: its lists replace the app's (the folder's own
JSON files stay). An answer that arrives after the app went back to Folders is
dropped (builder, Upload tab and the check at start).

## Back-up

Recent changes sit in `<file>-wal` beside the database while the helper runs, so
copying only the `.sqlite` file can miss them (seen 2026-12-22: 4 KB beside a
3.5 MB log). **💾 Back up now** writes one complete file into `backups/` beside
the database (`VACUUM INTO`); link that file to go back to it. Keep the live
file out of synced folders (Google Drive, OneDrive); back-ups may go there.

## Not done

- A second open window does not follow a switch by itself: it stops saving and offers "Load again".
- Copying items from one database into another.

## Tests

`bridge_library_databases.test.ts` (real SQLite, temp settings),
`library_databases_dialog.test.tsx` (the window, the switch, the joined history),
`svg_builder_database_mode.test.tsx` (templates reach the next database).
