# One icon that came twice (2026-12-30)

[Library database](library-db.md) · [tables and links](library-db-linked.md) · [sheets and second ids](library-db-sheets.md#tables-cellsmjs-countsmjs-aliasesmjs) · [groups](library-db-groups.md)

User, 2026-12-30: *"I have duplicates now in DB, can you remove them? find all of them."*

## Why there were two

An icon's id is made from its place under the opened folder. `…\Picked` held a copy of itself in `Picked\_split_output`: the same icon, opened from both places, had
two ids, and the database a row for each. 1,191 of the user's 5,969 icons were there twice (base 480, colored wiggle 590, bold geometric 121).

## What is the same icon

`placeKey` (`tools/bridge/library/twins.mjs`): **where it was made** (the app's dated folder in its path, whatever stands in front of it), its base name and
suffix, and its style. An icon that does not say all of it is nobody's twin. Looks are not compared: two pictures may look alike and be two icons.

## A copy that comes later

`POST /library/icons/put` knows it (`createPlaces`, `saveIcons` in `db.mjs`). Its id becomes another name of the icon that is there
([`icon_aliases`](library-db-sheets.md)), it is no second row, and what names it (sheets, finished files, use) shows the one icon.

| It has | Then |
|---|---|
| a higher version number, another drawing | the icon is redrawn: number, file, record and AI pictures are the copy's; words, label, group and finished files' record stay |
| the same or a lower number | nothing changes; it is not in the count answered |
| been taken out of the database | ✓ on 📁 Folders brings the icon back, under its own id |

✕ and Undo on a copy (📁 Folders) are ✕ and Undo of the icon (`leaving.mjs` `iconsOf`).

## Those that are there already

`POST /library/icons/twins {}` names them: `{ twins: [{ keep, gone, same, sheets }], left }`; with `{ merge: true }` they become one, all in one step
(1,191 pairs and 237 sheets: about a second).

1. **Which stays:** the one with finished files, for [badges and upload history](stock-upload.md) hang on its id; then the one whose base icon and styles have
   more files, icons, sheets. So a base icon and its styles stay together. Two that both have finished files are left as they are and named in `left`.
2. **Which drawing:** saved within 10 minutes of each other (one import) the higher version number, else the one saved later: a choice of the user counts more than a number.
3. **What comes along:** every version (another drawing of the same number gets the next free number), the AI pictures its record names, the similarity index,
   every sheet's cells and banner, use, links of finished files. Its id is an alias from then on; it is not in `removed_icons`, so no sheet waits for it.
4. Finished files of a sheet that shows another drawing now [are made again by themselves](library-sheets-follow.md).

The history has one line for all (kind `icon-twins`) and one per changed sheet; the way back is the backup made before.
No button does this: copies that come later never become a second row.

## Tests

`bridge_library_twins`; second ids in general `bridge_library_linked_sheets`, `bridge_library_removed_icons`, `bridge_library_groups`.
