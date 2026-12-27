# Folder scan performance (2026-11-06)

[Shared shell](shared.md) · [Storage](STORAGE.md) · since 2026-12-26 a scan reads [through the helper](folder-reading.md); this page is the browser's way

Every tab's scan (Batch, Selection V2, Generate SVG, SVG to upload, Upload)
walked the folder **one file at a time** (a `getFile()` per file just for size
and mtime), then read every pair file one at a time — each lookup re-resolved
from the root — and a return to Generate SVG repeated it all. On a
latency-bound drive (a cloud-synced folder) that is thousands of sequential
round trips.

## What changed

| Change | Where | Effect |
|---|---|---|
| Parallel walk: listings and file opens through one bounded pool (`WALK_CONCURRENCY` 24); the slot is held only while listing, never while children are walked; same nodes, same order | `src/lib/fs.ts` `readDirTree`, `src/lib/limiter.ts` | every tab's scan |
| Parallel pair-file reads (16 at once) through one shared loader | `src/selection/pairstore.ts` `loadPairFiles` — used by `loadPairDecisions` (Selection V2, Generate SVG) and `src/upload/discovery.ts` | ~1000 pair files no longer one by one |
| Session cache of parsed pair files per (folder handle, path, size, mtime); a hit is a deep copy; `saveMetaAt` forgets that file in every folder's cache (even an identical size/mtime write) | `src/selection/paircache.ts` | an unchanged rescan reads and parses no pair file |

Single-file reads (`loadMetaAt`: undo, reload after a run, Remove's "before")
stay uncached — they must see the disk as it is.

## Measured

`tests/scan_perf.test.ts`, a "slow drive" fake (every listing / lookup / open
waits; the old cost is calibrated on the machine as operations × measured
latency). 120 pairs, Windows, 2026-11-06: old one-at-a-time ≈ **16.8 s**; new
first scan **0.93 s** (−94 %); unchanged rescan **0.44 s** (−97 %, 612 instead
of 1092 operations, 0 pair-file reads); peak 24 in flight. The tests assert
≥ 80 % for the walk and for a first scan and a rescan, identical walk results,
cache hits / misses on size or mtime change / app writes, and per-folder
separation.

## SVG to upload row assembly (2026-11-06)

After discovery, SVG to upload read every pair's `export.json` and every
source SVG and SHA-256-hashed it, **one row at a time**, each lookup resolved
from the root — and again after every restart. Now (`src/upload/rowreads.ts`,
`assembleRows` in `rowmodel.ts`): rows assemble 16 at a time with at most 24
file operations in flight; a reader resolves each folder once per assembly; and
source hashes are stored per (SVG path, size:mtime fingerprint) in
`iconSplitter.upload.sourceHash.v1` (validated on read, newest 10 000 kept), so
an unchanged SVG is never read or hashed again — a changed fingerprint is.
Measured (`tests/upload_assemble_perf.test.ts`, 60 pairs, slow-drive fake):
old **7.58 s** → nothing remembered **0.23 s** (−97 %) → after a restart
**0.22 s** with no SVG read. Row previews stay behind Lazy previews.

## Upload tab: the first scan (2026-12-16)

User, on a reloaded page stuck at "Scanning export/ folders… 0 items": "it
takes a lot to prepare the first render". `lib/stockupload/discovery.ts` asked
the size and date of **every** file under the folder (12 of an icon's 16 files
are never listed there), then read each package's `export.json` **one after
another**, each found again from the root. Now:

- the walk asks only files inside an `export` folder and pair files
  (`WalkOptions.stat(name, path)`), and hands over its handles;
- records (and a sheet package's `sheet.json`) are read through those handles,
  24 packages at once, beside the pair files; listing stays in path order.

Measured (`tests/stockupload_scan_perf.test.ts`): slow-drive fake, 150
packages — 4 203 operations / **16.4 s** → under half the operations /
**1.2 s** (−93 %); 3 000 packages in memory — 2.7 s → **0.7 s**.

**Generate SVG mounts on its first visit** (`ui/Workbench.tsx` `SvgWorkspace`,
test `workbench_lazy_svg_tab.test.tsx`): it was the one folder tab mounted from
the start, so every reload scanned its folder beside the visible tab's scan.

## Upload tab: the list at once after a reload (2026-12-16)

User, after the change above: "load of 1280 is about 15 s — make it close to
1-2 sec". In the browser each folder / file call costs about a millisecond and
they queue; 1 280 packages still need thousands of calls, so scanning alone
cannot be that quick. `src/stockupload/scansnapshot.ts`:

- every finished scan is stored in IndexedDB (`scanSnapshots`, DB version 6),
  one entry per folder (its name + its combined members' names);
- at start, the moment the remembered folder is known (`bootTabRoot` `show`),
  the kept list is shown — before the folder is read, also while the browser
  still wants "Restore access";
- the real scan runs as before (busy text and top bar) and has the last word;
  an unchanged folder changes nothing (same scan key), a changed one replaces
  the list and the stored copy;
- validated on read (RULE 13): every record is parsed again, a damaged or
  foreign entry is ignored. Nothing is written to disk from it.

Not kept for 🗄 Database (2026-12-27): the database gives its packages itself, and writing their list a second time held
the page for a second after every refresh. Their records are read with turns for the page (`breather`).

Until the scan ends, a row may show a package that was removed or changed
outside the app since the last session. Test: `stockupload_scan_snapshot.test.tsx`.

## Batch state sync (2026-11-06)

After the walk, Batch synced every source group one at a time and rewrote its
`<base>.json` on every scan — the top-level `updated` stamp made every file
differ. Now (`src/batch/statewrite.ts`) a group is written only when something
besides that stamp changed (`sameExceptScanTime`), and groups sync 16 at a
time with results merged in group order. Measured
(`tests/batch_sync_perf.test.ts`, 60 groups, slow-drive fake, unchanged
rescan): ≈ 4.7 s → **0.18 s** (−96 %), no state file written.
