# ✎ Edit from a list, and the arrow back (2026-12-28)

[Upload](stock-upload.md) · [Deleted icons on artboards](svg-builder-deleted-icons.md) · [Finished files follow their icons](library-sheets-follow.md)

User: *"add option Edit. If it is a sheet it opens the SVG builder with this artboard and lets the user edit it quickly, then a small arrow to return back
to the list in the other tab. Same for single artboards with an icon, but it opens the row item in Generate SVG. Then a small arrow lets the user return back
to the same list in the other tab."*

## Contract

| ✎ Edit on | Opens |
|---|---|
| a sheet (Upload) | SVG builder, the sheet on the stage — as a click on its row there, so unsaved edits of another sheet are saved or asked about first |
| an icon (SVG to upload, Upload) | Generate SVG with **this row alone**, active, whatever its filters or the small preview would show |

- The button is in every row and beside every picture of the ▦ small preview (`ui/EditButton.tsx`, one component), and since 2026-12-29 in every row of the
  [yellow warning](library-file-links.md) about finished files, where the name is a link too. A repaired sheet leaves the warning as soon as the database has it.
- A line above the page, always in view (`ui/EditReturn.tsx`): **← Upload** / **← SVG to upload**, what is open, and "Show all icons" or ✕ to stay there.
- **Back** the list is as it was left: checks, filters, order, open preview, place of the page. A click on a tab ends the visit too.
- Generate SVG's own list is not touched: its filters, checks and place are there again after the visit.
- The opened tab shows the icon's row, or the stage, right under its pinned bar (`ui/reveal.ts`); its remembered place stays (`ui/scrollmemory.ts`).
- **The change reaches the finished files by itself** (🗄 Database): a changed sheet is saved as with 🗄 Save to DB when the user goes back; nothing is made when
  nothing was changed. An icon's files [follow its approved drawing](library-sheets-follow.md). On 📁 Folders the files are exported again by hand, as before.
- "Automatic save" of the SVG builder is respected: when it is off the line says to press ✓ Save artboard; an unsaved edit stays on the stage.
- What cannot be opened is said in the line: the icon is not in the folder that is open in Generate SVG (🗄 Database: not in the database, which [needs no folder](database-without-folders.md)); no folder is open there or the browser wants a click;
  the sheet is not in the SVG builder any more and only its finished files are left.

## How

`state/editvisit.ts` holds the visit `{ from, to, ids, name, state }`; it is not kept over a reload. `svg/useVisitedIcon.ts` and `svgBuilder/useVisitedSheet.ts` follow
it in the two tabs. An icon may have two ids (the folder was opened one level higher): `targetOf` of `stockupload/removerows.ts` gives the folder's.

## Handles

`{upload,upload-sheet,stock,stock-sheet}-edit-<id>`, `file-link-open-<id>`, `file-link-edit-<id>`, `edit-return-line`, `edit-return` (←), `edit-return-text`, `edit-return-stay`.

## Tests

`edit_icon_from_lists` (a folder), `database_no_folders` (an icon of the database), `edit_sheet_from_upload` (the real database code; the warning).
