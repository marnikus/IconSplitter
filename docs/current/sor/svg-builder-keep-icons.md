# SVG Builder — saved artboards keep their icons (2026-11-30)

Owners: `actions/selection.ts` `autoPlace`, `actions/artboards.ts`
`openArtboard`, `lib/svgBuilder/presetjson.ts` (`presetJsonOf`, `resolveIcons`),
`lib/svgBuilder/restoreicons.ts` + `actions/restoreicons.ts`. Test:
`svg_builder_keep_icons`.

## The rule

An artboard's icons are removed only by the user (×, editing the
sheet; a 🗑 declined one is [noted](svg-builder-deleted-icons.md)). What the open folder holds NEVER removes them:

- A scan does not touch saved artboards, and a decline
  concerns only the icons it names (2026-12-26). It took
  every icon the library did not have: on 🗄 Database one 🗑 would have emptied all
  611 artboards of the user, made from a folder that was never imported.
- Opening an artboard puts every icon id on the stage; the stage of an open
  artboard is not filtered by the library either.
- `sheet.json` writes an icon the library does not have right now as `{ "id" }`
  (no name) instead of dropping it, and reading keeps a cell whose entry has an
  id the library does not have (it is still counted as unresolved). Only a
  bare name that matches nothing leaves its cell empty.
- An icon not in the library is simply not drawn; it shows again when its
  folder is the library.

## Why (the incident)

Before, every scan removed from EVERY saved artboard the icons the scanned
library lacked (another folder opened, a partial scan, a discovery bug), and
the emptied artboards were then written to their `sheet.json`. On the user's
disk 57 sheets were emptied on 2026-11-26 and 51 more on 2026-11-30.

## Restore

After each scan, an artboard with NO icon left that the icons' export records
name (`<svg>.usage.json` history, "<artboard id> <name>") gets those icons
back: name order (the cell order is not recorded), cells kept, `countedIds`
set. Said once in a toast. Artboards that were never exported have no record
and cannot be restored.

## Removing moves folders reliably (2026-11-30)

`sheetmove.ts`, test `svg_builder_sheetmove_vanish`. ✕ on a template or artboard moves its folder into `.removed versions`. While copying, a file that is no longer there (the browser's temporary `*.crswap` twin, a file the app's own writer just replaced) is skipped, a source folder already gone counts as removed, and the move waits for the app's file writer (`sheetsync.exclusive`). Any other failure stops the move, clears the half copy and names the folder in the toast.

## Trash: short paths, 24 hours (2026-12-01)

`removal.ts` `trashFolderOf`, `trashpurge.ts`, test `svg_builder_trash`. A removed folder's place is `_artboard_sheets/.removed versions/<stamp>~<start of its name>`, cut so it is NEVER longer than the path it came from: Windows refuses paths over 260 characters, and the old `<name>~<stamp>` made long export file names up to 20 characters longer, so such a template could not be removed (the real case: 255 → 275). After every scan, every `.removed versions` folder under `_artboard_sheets` loses the entries whose stamp is older than 24 hours (an entry without a stamp is never touched; said in a toast when something was deleted). Undo of a removal older than that brings the lists back without the folders.

## Files at Windows' path limit (2026-12-01)

`sheetmove.ts`, test `svg_builder_sheetmove_longpath`. The browser writes a file through a temporary `<name>.crswap` twin (7 characters more), so a file whose path is 253–259 characters cannot be COPIED to a path as long as its own (the user's library has 55 such sheet files). A folder move therefore (1) renames each file across with the browser's own `handle.move(dir, name)` when it exists — no copy, no twin; (2) else copies, into a trash place at least 8 characters shorter than the source (`trashFolderOf` `TWIN_ROOM`); (3) leaves out and counts a file or folder the target still cannot hold — said in a toast, never blocking the removal. Once a file was renamed across, a failed move never drops the target.
