# Decisions about many icons are saved together (2026-12-26)

[Folder reading](folder-reading.md) · [Pair files](topics/pair-files.md) · [Library database](library-db.md) · [Helper](bridge-helper.md)

User: "why saving review decisions take several minutes?" and "saving approved in
DB should be also improved". Both were measured in the user's own run (1,516
icons, two folders opened as one) before anything was changed.

## What was slow

| Part | Before | Why |
|---|---|---|
| the decisions' files | 5 min 11 s, ~205 ms each | one after another; the browser needs ~15 calls per file, and each finished file is checked by it and by Windows — twice, since a copy is written first |
| into the database | 13 s of waiting, then 112 s | 1,407 icons in 1,407 requests: `storedRoot` hands out a **new object** for the same folder every time, so every icon looked like a folder of its own |

An Undo also redrew the whole list once per icon.

## The files

`selection/pairsave.ts` `savePairFiles(root, saves)` is the one way to save
decisions: a click or a bulk button in Generate SVG, its Undo and Redo (list open
or not), Remove (`selection/offline.ts`) and Selection V2. It answers which files
could not be saved, and why; it never throws.

1. `state/folderscan.ts` `replaceTexts` → `lib/disksave.ts` gives them to the
   helper, 250 files or 2 million signs per request.
2. What comes back is the browser's, **8 at a time** (`saveMetaAt`, as before): a
   file that is not there yet, one held by another program, a folder the helper
   does not know, no helper.

A folder the helper does not know yet is shown to it from 8 files on. For one
icon it is used only when a scan has made it known, so a missing helper never
delays a click.

**Several folders opened as one:** a file is where the first of them has it. A
folder that does not answer ends the asking: the file could be there, and must
not be written into the next one.

## The helper's side

`POST /folder/replace` (`tools/bridge/folder/save.mjs`), for a folder the page has
shown it can write in ([whose folder](folder-reading.md#whose-folder-it-is)):

- only `*.svg.json`, only inside the folder, only one that **is there**, never
  through a link, and only a whole JSON object;
- a copy beside it (`<name>.svg.tmp.json`), forced onto the disk, read back, then
  moved over the file in one step: the file is always whole, the old or the new.
  A file in use is tried again for a moment; then it stays as it was.

## Into the database

`svg/reviewundo.ts` `createReviewPlaces()` fetches each remembered folder **once**
per piece of work. Never call `storedRoot` per icon. Icons go 50 per request; the
rows hear of a group once, because each telling draws the list again.
`lib/diskview.ts`: an asked folder that is not in one of the joined folders is no
way into it — it was taken for one, and then no icon of the group was found.

## Measured

A full copy of the user's two folders and database, hidden Chrome, a real disk:

| | Before (the user's run) | Now |
|---|---|---|
| decisions' files | 205 ms each | ~3 ms each |
| into the database | ~89 ms each | ~4 ms each |
| 1,968 icons approved, all of it | — | 13 s |
| Remove of 1,867 rows (5,561 files with their styles) | not measured | 47 s, 20 s of it reading |

All 7,181 pair files of the copy were compared with the originals afterwards:
whole, none lost. The decision differs, and in 876 of them the paths: they were
written with another folder open, and a record read under this one gets its paths
from here (`lib/pairrebase.ts`, I-49, as before).

Tests: `pair_save`, `disk_save`, `bridge_folder_save`, `disk_view`, `library_approval_sync`.
