# Remove works without the file (2026-12-26)

[Remove a row](svg-remove-row.md) · [Library database](library-db.md) · [finished files](library-db-packages.md) · [folder restore](folder-restore.md)

User: *"if file is not available in folder it still should be able to remove it
from DB and make correct changes in folders and in DB"*. Remove in SVG to
upload, in Upload and 🗑 in the SVG builder answered *"Nothing was removed — the
decision could not be written"* for an icon whose file **was** there: the tab
worked in a folder borrowed from Generate SVG, and Remove looked only for one
stored under the tab's own key. The finished files (SVG + EPS, "✓ In DB") of a
declined icon also stayed in the database.

## What became of each item

`svg/reviewundo.ts` answers per item (`ReviewResults`), not one yes or no:

| Result | Meaning | Remove |
|---|---|---|
| `written` | `declined` is in the pair file | leaves |
| `same` | the file says so already | leaves |
| `gone` | the folder has no pair file for it | leaves the list and the database; nothing is made in the folder |
| `nowhere` | no folder is known | the same in Database mode; on Folders refused: there is nothing to change |
| `locked` | the browser may not open the folder — **never taken for `gone`** | stays; the click asks for access |
| `failed` | the file is there, but could not be read or written | stays, with the reason |
| `busy` | Generate SVG is working on it | stays |

The items that can leave do so also when others stay; the message counts both,
and those that stayed are one line in the log (`remove-left-out`).

| Rule | Where |
|---|---|
| A tab's folder is the one it **shows**, else its stored one, else the one it would borrow | `state/tabroot.ts` `workingRoot` |
| Database mode: an item its own folder lacks is looked for in the other tabs' folders (never a locked one) and declined there; the history entry names that folder | `svg/declineitems.ts` `declineElsewhere` |
| An item removed without a file carries `noFile` in the history: Undo and Redo reach the lists and the database without one. A file that came back is written as usual | `reviewundo.ts` `settled` |
| Upload in Database mode finds the pair file from the export's record; a sheet has none: only its files leave the database | `stockupload/removerows.ts` `targetOf` |

## The database

`library/approvalsync.ts` follows every decision:

- Every decline, Remove too, takes out the icon **with its finished files and
  the sheets that have no other icon** ([what goes with an icon](library-icon-leaves.md),
  2026-12-28). "Needs review" and "pending" take out the icon only:
  [the app asks about the files](library-file-links.md). The "In DB" notes
  follow (`packagesRemoved`).
- `approved` again brings back finished files that were removed last. An icon
  with `noFile` also comes back from the database's own history; every other
  icon is read from its folder.
- `POST /library/restore { icons?, packages? }` (`leaving.mjs` `restoreRemoved`,
  `journal.mjs` `removed`) puts back only ids whose **last** change was their
  removal, journaled like any write. The history keeps 2,000 changes: an older
  removal does not come back.

Measured on a copy of the user's database: one item out and back 14 ms, 300
items back 0.6 s.

Export files on disk are never deleted.

Tests: `remove_missing_file.test.ts`, `bridge_library_packages.test.ts`,
`upload_remove_row.test.ts`.
