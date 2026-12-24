# The app's JSON files are kept in a database too (2026-12-24)

Parent: [saved state in the database](state-database.md) · [choosing a database](library-db-manage.md)

User: *"nothing in json files only"*. Approvals, versions, titles, sheets and export records are in
JSON files beside the icons. They stay there — the app and the folder still work without a
database — but they are no longer the only place.

## The rule

- The helper keeps the **last good text of every JSON file of the app** in the folders the app works
  in. Its own file: `files/<name>.sqlite` beside the library database (the user's 18,000 files: 158 MB
  on the disk, 58 MB packed), so the library and its daily copies stay small.
- **Which files** (`filesync.mjs`): `export`, `metadata`, `template`, `sheet`, `icon-map`,
  `review-decisions`, `*.svg.json`, `*.usage.json`, `*.index.json`, and `<name>.json` beside a picture
  of that name. No other program's JSON, nothing in `node_modules` or a folder that begins with a dot.
- **Which folders**: every folder the app opens and whose full path it knows (`lib/rootstore.ts` →
  `state/keptfolders.ts`, once per page). One inside a kept one belongs to that one. Never a whole drive.
- **When**: looked through once (only files with another size or time are read; first time 12 s for
  18,000 files, then 3 s, in the background), then Windows says what changed and only those are
  read. After a restart the helper goes on by itself.
- A file that is no whole JSON never replaces the good text. A file that disappears is marked, not
  forgotten. A folder that is not there now (a drive taken out) changes nothing.
- A damaged file of copies is put aside and made anew; the app's settings never wait for it.

## Putting files back

⚙ Databases lists the folders. **Put N files back** writes the files that are missing while their folder
is still there; a file that exists is never touched (`wx`). Files of a folder that was removed are kept but
not put back: removing a package or a sheet removes its folder, and that was on purpose.

## Routes

`POST /library/files/keep { root }` → `{ root }` · `status {}` → `{ roots: [{ root, files, missing, gone,
checkedAt, note }] }` · `restore { root }` → `{ restored, roots }`. No route answers a file's text.

## Tests

`bridge_library_files` (real folders, real SQLite), `library_files_section` (the window).
