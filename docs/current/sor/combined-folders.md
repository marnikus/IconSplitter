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
- Stored as `{ combined: 1, members: [handles] }` (`packRoot` / `unpackRoot`,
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
- 📂 Location of a builder sheet and other full-path features need a single
  folder's path: with combined folders they copy the relative path only.
