# Library database — why it answers quickly (2026-12-26)

[Database](library-db.md) · [Linked sheets](library-db-linked.md) · [Helper](bridge-helper.md)

User, 2026-12-26: *"make sure it reads in DB and out is optimized and takes less than right now, at least 80 % quicker."*

## What was slow

An icon's row is ~40 KB and an export record ~30 KB (23 KB of them the export settings). Every list read those whole rows,
parsed them, picked a little and wrote it as JSON again — at every question, although nothing had changed.

## How it works now

| What | Where |
|---|---|
| **Ready lines.** `icon_rows` and `package_rows` hold the ~2 KB a list needs of an item, already as JSON text, written together with the item | `icons.mjs`, `packages.mjs` |
| **Ready answers.** A list put together once is kept as bytes; the next question gets the same bytes. A write changes only its own items' lines | `memory.mjs`, `lib.ready.*`, `READY` in `routes.mjs` |
| **Settings once.** Records name their export settings (`record_settings`); a page that asks with `{ shared: true }` gets them once and puts them back (`src/lib/library/client.ts` `listPackages`), an older page gets whole records | `settings.mjs` |
| **Nothing for nothing.** An item saved as it already is writes no row, no history entry and keeps its time | `putOne` in each module |
| **Quiet moments.** The log is folded into the file, and old history entries leave, 3 s after the last save — not within it | `foldLater` in `db.mjs` |
| **Only the asked ones.** `icons/list`, `icons/indexes`, `icons/saved`, `packages/saved` take `{ ids }` | `routes.mjs` |

Never stale: before every read and write `memory.fresh()` asks `PRAGMA data_version`; when another program wrote to the
file, everything is read again and missing lines are made (`catchUp`, also when a file is opened). A write that is taken
back empties the memory.

`PRAGMA synchronous = NORMAL`: a crash of the app or the helper loses nothing; a **power cut** may lose the last moments of
saves, never the file.

## Measured (the user's data: 1,728 icons, 868 packages, 611 artboards; median)

| | Helper's own work | Over HTTP, as the page sees it |
|---|---|---|
| all icons | 146 → 0.01 ms | 170 → 18 ms (3.6 MB) |
| the Upload tab's packages | 282 → 0.01 ms | 455 → 34 ms (26 → 6 MB) |
| "In DB" notes of all icons | 66 → 0.01 ms | 78 → 1.2 ms |
| artboards | 14 → 0.01 ms | 17 → 4.4 ms |
| history window | 13 → 1.6 ms | 5.3 → 1.8 ms |
| save 1 changed icon, then list it | 137 → 0.5 ms | — |
| save 1 changed icon | 2.0 → 1.0 ms | 3.1 → 1.7 ms |
| save 50 changed icons | 62 → 28 ms | 109 → 49 ms |
| save 1 artboard · 100 | 1.3 → 0.2 · 46 → 9.5 ms | 2.4 → 0.9 · 41 → 12 ms |
| save 1 package | 2.2 → 1.2 ms | 3.2 → 2.1 ms |

Lists are 85–99 % quicker. A **single save** is not 80 % quicker: about 1 ms of it is the request itself, and the drawing,
the documents and the history entry have to be written. The first question after the helper starts reads the lines once (10–55 ms).
A file from before schema 6 is prepared when it is first opened (0.5–0.7 s, once).

Tests: `bridge_library_speed` (after every kind of write the kept lists equal a database opened anew; refused writes;
another program's writes; settings; the upgrade), `library_shared_settings` (the page's side).
