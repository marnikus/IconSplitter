# Folders are read through the helper (2026-12-26)

[Shared shell](shared.md) · [Scan performance](scan-performance.md) · [Helper](bridge-helper.md) · [Root paths](invariants/paths.md)

User: "it should be able read 1000 icons per second". The database could already
(27,000 icons a second); the **folder** could not. A browser answers one folder,
one size, one file per call: the user's 38,033 files (2,952 rows) were ~107,000
calls. The helper is a plain program on the same PC: it lists all of them in
0.9 s and reads 10,000 texts a second.

## How a scan reads

`state/folderscan.ts` `openFolder(root)` → `lib/diskview.ts` gives a **view**: a
folder like any other (`DirHandleLike`), so every rule of every scan is
unchanged. While the scan runs:

| What | Comes from |
|---|---|
| folders, names, sizes, times | one listing by the helper (`stamp()` on a file: no call) |
| `.json` and `.svg` texts | the helper; what is asked in one moment is one request (200 files, two at a time) |
| pictures, writing, a name in other capitals, any doubt | the browser's own handle |

`close()` ends it: the same objects then read through the browser again, so a
handle kept from a scan never shows an old size. One view per folder, so what is
remembered per folder (`paircache`, `scancache`) stays valid.

Used by Generate SVG, SVG to upload (with its row assembly, `nowReading`), SVG
builder, Upload and Selection V2. A combined root: each member by itself.

## The page keeps its turns

User: "micro freezing on Generate SVG tab as moving mouse". Read this way a scan
waits for nothing, so nothing let the page draw either: with two folders open
(72,398 files) it stood still for 2.2 s in one piece.

- `lib/yield.ts` `breather()`: every small piece of work asks first; after 8 ms
  all of them wait for one turn of the page. Used by the walk (`lib/fs.ts`), the
  pair files (`selection/pairstore.ts`), the pairing (`pairEntriesInPieces`) and
  the handing out of the texts (`lib/diskview.ts`).
- The queue of `lib/limiter.ts` no longer moves all who wait for each one that
  starts (1.8 s of the 2.2 s), and a free place goes straight to the next one:
  a newcomer could take it too, so more ran at once than allowed.
- The folder filter (`svg/usefoldermembership.ts`) and the ["In DB" notes](library-db-note.md)
  look at their files through one short view: 3,415 browser calls while opening,
  not 13,343.
- Tried and dropped: a turn of `background` priority (the scan never went on),
  waiting for the next drawn frame (no smoother).

Opening the second folder with the mouse moving, same busy PC: longest
standstill 2,206 ms before, ~200 ms after; the rows are there after 8 s, not 9.
Single late frames of 25 to 45 ms remain while it opens.

## Approvals and the import into the database

`library/approvalsync.ts` and 🗄 Import approved to database
(`svgBuilder/actions/libraryimport.ts`) read the same way. For approvals only the
asked folders are listed (`openFolder(root, dirs)`; of their pictures just the
names), 200 at a time, and one group is saved while the next is read. A folder
inside another asked one is read with it: an icon's styles lie in folders of its
own. A text asked for twice in such a look is read once. Many decisions are
[saved the same way](folder-saving.md).

## Whose folder it is

The app often knows a folder's path only by its name, and a copy may have the
same one. So the page **makes an empty file** `.check-<32 random signs>.tmp`
through the browser, the helper has to find it (empty, under a minute old), and
it is removed. Once per folder and page load. That is also the permission: the
helper reads for a page only a folder the browser lets that page write in.

- The key it answers with is random and lives until the helper restarts (then
  the page proves again).
- Only `.json` and `.svg` inside that folder, up to 8 MB, never `secrets.json`,
  never through a link that leads out. A folder with links in it is not listed.
- It writes one kind of file only, [an icon's own record](folder-saving.md), and its
  log names no file.

## When it cannot

Then the browser reads as before, and the log says why (`read-by-browser`): path
not known (a new folder waits up to 1.5 s for it), no right to write yet, helper
not running, another folder of that name. A helper that stops in the middle: the
rest of that scan is read by the browser.

## The helper's side

`tools/bridge/folder/`: `disk.mjs` reads, `routes.mjs` speaks
(`/folder/open`, `/folder/list`, `/folder/read`). Times are cut to whole
milliseconds, as Chrome does: `size:time` is saved in pair files and in the
database, and a rounded one would make every file look changed (checked on
38,033 files). `threads.mjs`: 16 reading threads instead of Node's 4 — opening
a file is the slow step on Windows. C++ was not needed.

## Measured (copy of the user's folder, hidden Chrome, Database mode)

| | Browser | Helper |
|---|---|---|
| Generate SVG: rows there after | 31.7 s (20.8 s with nothing else running) | 4.0 s (3.4 s) |
| … browser calls | ~107,000 | ~1,900, all for the pictures in sight |
| … longest freeze | 1.1 s | 0.3 s |
| SVG to upload: rows there after | — | 4.4 s; a rescan 1.5 s |
| Approved icons into the database | 57 a second | 730 a second (1,743 icons in 2.4 s; reading alone 1,800 a second) |

🗄 Import approved to database, the whole library in the real browser: 1,743 icons,
58 templates and 611 artboards in 6 s, never blocked longer than 0.07 s.

The last line is the app's own code outside the browser, each browser call taken
as 0.3 ms. What is left there is the documents: ~35 KB per icon are read and
saved with it.

Checked on the whole copy: each of the five scans finds the very same through the
helper as through the browser.

Found on the way, and gone: `selectRows` searched all records again for every
pair (0.4 s), and `loadMetaCache` parsed the whole metadata cache again for every
row (870 times, 2.8 s; one freeze was 1.2 s, now 0.25 s).

Tests: `scan_breathes`, `folder_membership_hook`, `bridge_folder_read`, `disk_view`, `upload_metacache`, `library_approval_sync`.
