# Combined folders — several folders as one root (2026-11-30)

Owners: `src/lib/combinedroot.ts` (the merged view, pack / unpack),
`src/ui/pickroot.ts` (`addNextPickTo`), `src/ui/FolderBar.tsx` (the button and
the row), `src/batch/store.ts` (kept as member folders),
`src/svgBuilder/iconmapstore.ts` (one icon map per folder). Tests:
`combined_root`, `combined_root_builder`.

## What the user sees

Every tab with an **Open folder** button (Batch, Selection, Generate SVG, SVG to
upload, SVG builder, Stock upload) shows **＋ Add folder** beside it once a
folder is open (`<open-folder testid>-add`). It picks another folder and joins
it to the open one: the tab scans both as ONE list. More can be added. **Open
folder** starts over with a single folder. The path row reads
`N folders combined` with each member's full path (its name while unknown).
The combination is remembered per tab and restored on reload; one
🔓 Restore access click asks the browser for every member.

## The Folders dropdown (2026-12-01)

With more than one folder in the list, **Folders n/N ▾** (`<open-folder testid>-folders`) sits beside ＋ Add folder: each folder with a checkbox (`…-folder-check-<k>`) and ✕ (`…-folder-remove-<k>`). Unchecked = kept in the list and remembered, but not read; ✕ = off the list (nothing on disk changes). The last checked folder cannot be unchecked; a list of one is a plain folder again. Each change hands the new root to the tab's own open step (`pickroot.queueRootForNextPick`: the next pick answers with it, no dialog), so every tab rescans the same way. Test `combined_root_folders`.

## How it works

A combined root is a `DirHandleLike` like any folder, so no scan, read or write
in any tab knows about it:

- Every member's content sits under the SAME relative paths (paths recorded in
  pair files keep working). Folders of the same name are merged, recursively.
- A file two members both have: the first member's wins.
- A new file goes where its folder is. In a merged folder it goes to the member
  whose files share the longest start of its name (a sidecar lands beside its
  file), else the first member. A new root-level file or folder: the first.
- `removeEntry` removes from every member that has the entry.
- Stored as `{ combined: 1, members: [handles], off: [unchecked places] }` (`packRoot` / `unpackRoot`,
  validated on read); a combined root has no full path of its own — each member
  keeps and restores its own (`knownroots.ts`).

## SVG builder: icon-map.json

`icon-map.json` lives ONLY inside a `_split_output` folder (user rule,
2026-11-30; `iconmapstore.ts`, test `svg_builder_iconmap_place`): the opened
folder itself when it is `_split_output`, else the `_split_output` inside it
(only the icons under it, paths relative to it). A folder with neither gets no
map at all — the bar says so. With combined folders each member follows the
same rule with only its own icons (`memberHolding`). Maps written elsewhere by
older builds are not deleted by the app. 📂 on an icon opens the
member folder that holds it.

## Limits

- Root-level app files (legacy `review-decisions.json`, `_artboard_sheets`)
  are read first-member-first and created in the first member.
- The same pair id in two folders lists both rows; nothing is de-duplicated.
- 📂 Location (2026-12-01, `combinedroot.homeRootOf`, `ui/locate.ts` `placeOf`,
  test `combined_root_location`): the place is built from the MEMBER folder that
  really holds the item — its own full path — in every tab and for a builder
  sheet's folder. Before, a combined root gave a relative path that Explorer
  could not open, and it looked like success. A Location that does not open is
  now said as a problem (red), with the reason.
