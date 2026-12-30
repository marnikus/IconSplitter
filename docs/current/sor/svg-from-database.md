# Generate SVG on 🗄 Database (2026-12-28)

[Generate SVG](svg-generation.md) · [without folders](database-without-folders.md) · [database](library-db.md) · [versions and links](library-db-linked.md) · [every version and AI picture](library-db-icon-files.md) · [choose, remove, paste](library-db-icon-parts.md)

The list is the database's icons; no folder is read (`svg/world.ts` follows the switch, `svg/databaselist.ts` lists).

| What | On 🗄 Database |
|---|---|
| Rows | every icon in the database: base icons and styles, with their [group](library-db-groups.md) (never a folder or path), titles. The drawing is asked for when it is seen |
| Status | always *approved*: the database holds approved icons only |
| ✕ Decline | the icon leaves the database [with its finished files and its empty sheets](library-icon-leaves.md), the row stays and says so; ✓ or Undo brings it back as it was |
| 🗑 Remove | the same, and the row goes too; Undo brings both back. Only the rows chosen, not the other styles |
| Versions | the drawings the database kept (the last 20), [every version taken from the files](library-db-icon-files.md) and the current one; **Show** makes an earlier one the icon's drawing now. It is a change like any other: sheets and finished files follow |
| AI source | shown when the database has its pictures ([⇪ Import versions + AI sources](library-db-icon-files.md)); without them the row is the drawing alone. Another one is chosen with a click; a style row has its Base · Stroke preview |
| 🗑 and 📋 Paste in a preview | [change the database](library-db-icon-parts.md), one Undo step each |
| ✎ Edit | saved into the database at Finish; Undo and Redo too |
| Copy, Code, Get data, Download | from the database |
| ⚠ marks, generating and regenerating, registering, styles | on 📁 Folders only: the button is not there, or says so |
| Filters | the ones the database can answer; **Group** in place of Folder; search and the name sort read the group, not the path |
| Move to group… | the checked icons into one group (`svg-move-group`) |

The list follows the database by itself: an icon saved, removed or changed in another tab is asked for alone, after 0.3 s.

## How

| Rule | Where |
|---|---|
| The database as one in-memory folder: previews, editor, Copy and Download need not know the difference. A drawing written into it is saved with `icons/redraw` | `library/svgroot.ts` |
| Rows, news, the first list | `svg/databaselist.ts`, `library/news.ts` |
| Decisions, their Undo and Redo | `library/decide.ts`, `svg/reviewundo.ts` |
| Earlier drawings: `icons/pairs`, `icons/drawings`, `icons/version` | `lib/library/iconhistory.ts`, helper `history.mjs` |
| An answer that comes after the switch turned is dropped | `svg/world.ts`, `databaselist.ts` |

The list on screen and the switch can differ for a moment, while work of 📁 Folders is still running: then nothing is decided or
written, and that is said.

Tests: `svg_database_list`, `svg_database_work`, `svg_database_variants`, `bridge_library_icon_history`, `database_no_folders`.
