# Everything the app saves is in the database (2026-12-24)

Parent: [library database](library-db.md) · [JSON files](state-files.md) · [storage map](STORAGE.md) · [choosing a database](library-db-manage.md)

User: *"everything we save we save in database now. Nothing in the browser … all
settings, all history, all changes on pages, all save states and templates"* — after
"this browser's storage is full — the change is kept only until the page is reloaded":
a browser gives an app about 5 MB, and the upload history alone was 1.4 MB.

## The rule

- Table `documents` of the library database in use holds **every** store of the app
  (`iconSplitter.*`, `batch-prefs-v1`): one row per store, its text whole. On 📁 Folders
  too — the switch only says where the ICONS are read from.
- The JSON files the app writes into the user's folders are kept too: [JSON files](state-files.md).
- Where another page of these docs says "localStorage `iconSplitter.…`", read "the store
  `iconSplitter.…`": key, text and validation (RULE 13) are unchanged, only its home is new.
- `src/state/safestorage.ts` is the ONE way in (`readKey`, `writeKey`, `writeKeyChecked`,
  `removeKey`, `storedKeys`). `tests/state_no_browser_storage.test.ts` names any file that
  calls the browser's storage itself.

## What a browser still keeps

| What | Why |
|---|---|
| `iconSplitter.database.v1` `{ v, url, path }` | the database's address |
| `iconSplitter.unsent.<window>` | changes the database has not taken yet; gone when it has |
| IndexedDB `handles`, `rootpaths` | folder permissions: a browser gives them to no one else |
| IndexedDB `secrets` | passwords and API keys (RULE 20): never in a database that is copied and backed up |
| Cache of the icon search | downloaded program files |

## How it works

1. **Start** (`main.tsx` → `storageopen.ts` → `ui/storagegate.ts` → `state/dbattach.ts`). The storage
   is held: a store that reads too early throws. The state is read once into memory, then `start.tsx`
   loads the app — every store still reads in the same moment. About 0.35 s.
   **The one-file page runs its files in the order the bundler wrote them**, and what a file with an
   `await` loads later is put ABOVE that file. So the `await` stands alone in `storageopen.ts`, never in
   `main.tsx`; the build refuses any other order (`tools/startorder.mjs`), and the page before it stays in use.
   From 2026-12-24 to 25 the order was wrong: every opening of the page emptied the row badges, and the next
   upload replaced the upload history by its own run (the old one is in 🕘 History and the daily back-ups).
2. **A change** (`state/dbstorage.ts`) is sent at once; changes of one moment are one request,
   one request is under way at a time.
3. **The helper does not answer**: the app goes on, changes wait in memory and in `unsent`, and
   are sent when it is back (0.5 → 5 s). A page closed meanwhile delivers them at its next start,
   unless that store was saved over since — then the later one counts.
4. **Two windows or browsers**: every row has a number (`rev`), every save says which copy it rests
   on (`base`). Windows of one browser tell each other (BroadcastChannel); another browser's saves
   are taken when the window is looked at. If both changed one store, the upload records (runs,
   site statuses, factories) are joined; of anything else the last change counts.
5. **Another database chosen** (`library/switchdb.ts`): everything is saved to the old one first; the
   new one takes along what it has none of, keeps its own otherwise, upload records are joined, and
   the page loads again. Another window's save is refused (409) and it says so.
6. **Auto upload** is on in every browser now, so the helper lends it to one window
   (`/library/state/lease`, `useAutoUpload.ts`).

## The move out of the browser (`state/dbmove.ts`)

Once per browser, at its first start with this helper. Nothing leaves the browser before it was
**read back** from the database. The database has none: the browser's moves. Both differ: the
database's is in use, the browser's is kept in table `aside` (never read by the app); the upload
records are joined, by what this browser last sent (`library/docmarks.ts`). The builder's newer
lists in IndexedDB `builderLists` move too. A browser never moved and without a helper works as
before; it moves by itself once the helper answers and nothing runs.

## What the user sees

`storage-status` in the top bar, `data-state`: `saved` (✓ Saved in library.sqlite) · `waiting` (how
many changes, why) · `moved` (another window chose another database) · `browser` (no database yet) ·
`memory` (opened without it, nothing is saved); `storage-status-reload`. Before the app, only when the
database does not answer: `storage-gate` with the path, the reason, and `storage-gate-without`.

## The helper (`tools/bridge/library/`)

| File | |
|---|---|
| `state.mjs` | `/library/state/get { since }`, `put { items: [{ key, text, base? }], path }`, `aside`; a removed store stays as an empty text |
| `journal.mjs` | only the upload records are in 🕘 History: saves within 10 minutes are one line, the newest 10 lines per store |
| `autobackup.mjs` | one complete copy a day, `backups/<name> auto <date>.sqlite`, the last 7 |
| `cache.mjs` | split previews and the last scan (`state/previewcache.ts`): `cache/previews.sqlite` beside `databases.json`, 120 days. Can be made again, so not in the library file or its back-ups |
| `lease.mjs` | one window for the automatic work, 150 s |

Schema 5 adds `documents.rev` and `aside`; an older helper refuses a newer file.

## Not done

- A window not looked at learns of another BROWSER's change only at the next look.

## Tests

`state_database` (move, waiting, joins, two windows), `state_database_ui` (start page, sign, previews),
`state_database_switch`, `state_no_browser_storage`, `start_order` (the real `main.tsx`, bundled), `stockupload_auto_lease`,
`bridge_library_state`, `bridge_preview_cache`; for the JSON files `bridge_library_files`, `library_files_section` — the helper's real code and real SQLite
(`tests/helpers/statedb.ts`).
