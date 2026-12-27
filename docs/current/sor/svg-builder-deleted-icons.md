# SVG Builder — an artboard with a deleted icon is not valid (2026-12-26)

[Artboards keep their icons](svg-builder-keep-icons.md) · [Linked database](library-db-linked.md) · [Upload](stock-upload.md)

User: *"if icon deleted but was in artboard this artboard not valid any more and not allowed to export itself or upload on
stock until it fixed."*

## Contract

- **Deleted = a decision**: 🗑 on the stage, *Remove* in SVG to upload / Upload, *declined* or the approval taken back in Generate SVG. An
  icon the library merely does not have (another folder, not imported yet) is **not** deleted.
- **The artboard remembers it** (`lib/svgBuilder/losticons.ts`): `lost: { <icon id>: { label, at } }`. The icon's cell keeps its id, so nothing
  shifts; nothing is drawn there. Its lock goes, and a banner icon falls back to the first icon.
- On 🗄 Database a sheet with no other icon [leaves with it](library-icon-leaves.md), and every cell of a sheet that lost one must be filled (2026-12-28).
- **Not valid** while a lost icon is still in a cell. Then no file of it is made — ⇪ Export package, the Export menu (SVG, PNG, copy),
  🗄 Save to DB (`actions/losticons.ts` `whyIncomplete`). The other checked artboards are exported; the toast names the refused ones and why.
- **The same check** refuses an artboard with icons the open library does not have: they were left out of the finished sheet in silence before.
- **Fixed** by another icon in the cell (✕ on the red cell: a new icon; Shift+click: the cell stays empty, which is enough on 📁 Folders only; a click in the library fills it first;
  Reshuffle) and ✓ Save artboard — or by approving the icon again: Undo, or in Generate SVG. It is then back in its cell on every artboard.
- **Files made before** still show the deleted icon. The note therefore stays after the fix, and the Upload tab holds the sheet back until
  its files are newer than the note: `lib/stockupload/deletedgate.ts` compares it with the record's `timestamps.committedAt`.

## Who marks the artboards

| When | Who |
|---|---|
| the builder was opened in this session | `actions/decline.ts` `dropAssets`, told by every decision (`declineasset.ts`), on Database by its news alone (`useLibrarySource.ts`) |
| it was not opened yet | `keptartboards.ts` (mounted in `LibraryModeSwitch.tsx`) writes the kept list |
| Database mode, at the load | `adoptLists`: the answer of `artboards/list` names the removed icons that are still on an artboard; the notes are sent back to the database |
| the icon is there again | `findOnArtboards`, after every load, scan and saved icon |

## Upload

`lostsheets.ts` tells the Upload tab which artboards have a note. The tab's list is marked once (`deletedIcons`), so ⇪ Upload, the
[factory](stock-upload-factory.md) and [Auto upload](stock-upload-auto.md) all leave such a sheet out: a row error, a line in the confirmation,
"2 with a deleted or declined icon" on a factory line.

## Handles

`builder-artboard-deleted-<id>` (row), `builder-cell-<i>` with `data-gone="true"` and its `builder-cell-exclude-<i>` (stage), `stock-deleted-icon-<id>`
(Upload row), `stock-upload-skipped-deleted` (confirmation).

## Known limits

- An artboard that lost the icon *before* it was deleted (you took it off first) has no note; its older files show the icon until they are made again.
- A sheet package whose artboard is not in the builder's list any more is not held back.

## Tests

`svg_builder_lost_icons` (rules, the kept list, the upload gate, the factory), `svg_builder_decline` (stage, export, fix, Undo),
`svg_builder_save_to_db` (the database's word, Save to DB), `stockupload_file_gate_ui` (the real Upload tab).
