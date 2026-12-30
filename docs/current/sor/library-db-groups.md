# Groups of icons, only in the database (schema 11, 2026-12-30)

[Library database](library-db.md) · [without folders](database-without-folders.md) · [folder label](library-db-folder-label.md)

User: *"no connection to any folders anymore if it set to DB mode! use only groups and it a virtual group where icons belong but
not use any folders or anything connecting to folders!"*

**On 🗄 Database an icon belongs to a group, and nothing else says where it is.** A group is a name kept in the library
database. It has no folder, no path and no link to one. 📁 Folders mode does not use groups and is unchanged.

## Rules

- Every icon is in **exactly one** group. "**Ungrouped**" holds the icons that are in no group. It always exists, has id `0`
  and cannot be renamed or removed. No group can be named "Ungrouped".
- A new icon goes to **Ungrouped**. That includes an icon approved on 📁 Folders that the database did not have before. No
  group follows a folder.
- An icon that is taken out and brought back by Undo returns to its group, if that group still exists.
- **Removing a group moves its icons to Ungrouped.** It never removes an icon.
- Names are trimmed, 1–80 characters, and unique ignoring case.

## Tables (`tools/bridge/library/groups.mjs`)

| Table | Holds |
|---|---|
| `icon_groups` | `id`, `name` (unique, NOCASE), `created_at`, `updated_at` |
| `icon_group_members` | `icon_id` → `group_id`. No row means Ungrouped. The trigger `icon_group_gone` removes the row when the icon is removed |

Membership has its own table so that moving thousands of icons rewrites only small rows. An icon's row in `icons` is about
100 KB. Lists add `"groupId"` and `"group"` to every icon when they answer, from memory, so a rename or a move does not
rebuild the ready lines in `icon_rows`. An icon's journal "before" includes its `groupId`.

## Helper routes

| Route | Body → answer |
|---|---|
| `POST /library/groups/list` | `{}` → `{ groups: [{ id, name, count, createdAt, updatedAt }] }`, with Ungrouped first |
| `POST /library/groups/create` | `{ name }` → `{ group: { id, name } }` |
| `POST /library/groups/rename` | `{ id, name }` → `{ group }` |
| `POST /library/groups/remove` | `{ id }` → `{ moved, ids }` (the icons it had, now Ungrouped) |
| `POST /library/groups/move` | `{ ids, group }` → `{ moved }` (`group` 0 = Ungrouped) |

A refusal (empty name, name in use, no such group) is HTTP 400 with its reason.

## Journal

Every change is one line in `changes`, and **Revert** in the history window undoes it:

- `group`: added (before = null), renamed (before = `{id,name}`) or removed (before = `{id,name,icons}`). Reverting a removal
  makes the group again with the same id and moves its icons back.
- `group-move`: one line per move, whatever the number of icons, with before = `{name, from: {iconId: groupId}}`.

## The first groups: from the folder names, once (`groupsfirst.mjs`)

When a database from before schema 11 is opened:

1. **A whole copy is made first:** `<file>.before-groups-<YYYY-MM-DD>`, beside the database, written with `VACUUM INTO`
   (so it also has what is still in the `-wal` file). If no copy can be made, the database is not opened and nothing changes.
   If today's copy is already there, it is kept, because it is still the older state.
2. In **one transaction**, each icon goes into the group named after its folder label (`icons.folder`, the last part of the
   path). Two different folders with the same last part become `parent › leaf`. An icon without a label is Ungrouped. The
   `meta` key `groups` records that this was done, and it is never done again.
3. Nothing is removed. `icons.folder`, `source_root`, `source_path` and every other row and column stay as they were.

If it is interrupted, nothing of step 2 is kept and the next opening does it again. Running it twice changes nothing.

**Dry run on a copy of the user's database (2026-12-30):** 4,591 icons became Picked 2,794 and test_process_6 1,797, with
Ungrouped 0. The first opening took 2.0 s and the second 0.13 s with nothing changed. Rows added: `icon_groups` 2,
`icon_group_members` 4,591, `changes` 2, `meta` 1. The copy was made once.

## On screen

Only on 🗄 Database. On 📁 Folders the helper is never asked about groups, and every tab behaves as it did before.

| Tab | Groups there |
|---|---|
| Generate SVG | **Group** filter (`svg-filter-group`), with ⚙ Groups beside it; each row's line under the name shows its group (`svg-persist-<id>`) and no path; **Move to group… (N)** in the bulk bar (`svg-move-group`) |
| SVG to upload | **Group** filter (`upload-filter-group`); each row shows its group (`upload-group-<id>`) and no path or export folder |
| SVG builder | icon library: **GROUP** filter (`builder-filter-group`), ⚙ Groups and **Move to group…** for the checked icons (`builder-move-group`), together in `builder-group-bar`. No 📂 Location; the Final-artboards search does not search the sheet's folder |
| Upload (FTPS) | no path line and no export folder in the rows; the search does not search the export folder. Packages have no group filter (see below) |

- **The filter** (`ui/GroupFilter.tsx`) uses the same MultiSelect as every other filter, with Invert. Its values are group ids,
  so a rename keeps the pick. It is saved in the tab's list view under `group`; folder picks saved before are no longer read.
  The pick of a group that was removed is dropped by itself.
- **⚙ Groups** (`ui/GroupsDialog.tsx`, handles `groups-*`): ＋ New group, ✎ Rename / ✓ Save, 🗑 Remove (asks first). Ungrouped
  is listed and marked "always there".
- **Move to group…** (`ui/MoveToGroup.tsx`, handles `<id>-menu`, `<id>-to-<groupId>`, `<id>-new-name`, `<id>-new`): a group
  from the list, or a new one made and filled in one go. A single request moves them all. The button says "Moving…" while it
  works, and the tab's status line gives the result.
- Search and the name sort read `<group>/<name>`, not the folder path.
- One list for the page (`library/groupstore.ts`). Rows name their group by id, so a rename changes only that list. A move or a
  removal tells the tabs which icons changed (`announceLibraryChanged({ saved })`), and only those icons are read again.
- The history window calls the lines "Group" and "Icons moved to group".

**Left as they are on purpose:**
- The icons' stored `sourcePath`, `relPath` and `dirPath` are still the keys of the in-memory trees and pair documents. They are
  not shown.
- The builder's category chips come from the icon's stored `category` (at import, the folder's name).
- Get data still gives the stored file path.
- The artboards' "Work name" comes from their sheet name.
- FTPS's sort "Folder / path" and the Auto upload "from the folder" choice are unchanged.
- Templates and artboards have no groups.

## Tests

`bridge_library_groups` (migration, copy, run twice, same-name folders, new icons, create/rename/move/remove, journal and
revert, Undo of a removal, routes). `group_filter` (filter, ⚙ Groups, Move to group against the real database),
`svg_database_list`, `upload_only_database`, `svg_builder_database_mode` (each tab on 🗄 Database: groups, no folder).
