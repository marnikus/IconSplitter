# Finished sheets follow their icons (2026-12-27)

[Linked database](library-db-linked.md) · [Save to DB](library-save-to-db.md) · [Finished files linked to their icon](library-file-links.md) · [Upload: older files](stock-upload-old-files.md)

User: *"why does it ask me to update the sheet in the builder after an icon is changed? It is already in the DB and all icons are linked; why does it not do so
automatically?"*

On 🗄 Database a sheet draws its icons as they are now. Its **finished files** (SVG + EPS, what a stock gets) are made again by themselves too when an icon
on it was changed. Nobody has to press anything.

## Contract

- **Which sheets:** those with finished files that show an older drawing of an icon (`sheetOlder` in [the links](library-file-links.md)). A sheet that never was
  finished is not touched. Nothing is asked of an AI and nothing is written into a folder.
- **Only the drawings change.** The files' name, title, keywords and accepted text stay as the stock got them (`svgBuilder/keptfiles.ts`), so do id, badges
  and upload history. The files made before stay in 🕘 History.
- **The user's own edits of a sheet** (look, words, places, another name) still go into its files with 🗄 Save to DB: the row says "↻ Changed · save to DB".
- **A sheet with a declined or deleted icon** is not made again: the app cannot choose another icon. The [bar](library-file-links.md#the-bar-in-svg-to-upload-and-upload) asks.
- **Files that cannot be made** are tried once; the row and the bar say why. Another change of an icon is a new try.
- **Never felt:** it works while the mouse, the wheel and the keyboard are still for 1.2 s (or the page is in the background), sheet by sheet, and waits while an
  upload, an export, an import or a save runs (`lib/pagerest.ts`, `lib/runbusy.ts`). No reload of the page and no other database until a group is sent.
- **Words need the computer's fonts**, and Chrome gives those to a page in front only: until it was seen once after a reload, a page in the background waits
  (`textFontsReady`, `lib/upload/textoutline.ts`; a refusal is never remembered as a missing font).
- **Stop / Go on** in one line above the lists: `{upload,stock,builder}-sheets-follow`, `-stop`, `-go`. Longer work also has a counted bar (`sheets-follow`).
- Rehearsed on a copy of the user's database (461 sheets): names, words inside both files, badges, uploads and all other packages the same as before; with the
  mouse moving nothing is made, at rest the longest standstill is 0.1 s.
- What became old while the app was closed is made when it opens. After a refusal of the database it is tried again in a minute.

## How

`svgBuilder/sheetfollower.ts`, started by the shell (`Workbench.tsx`) on every tab; the builder need not have been opened.

1. `onLibraryChanged` → 1.2 s → `POST /library/packages/links` says which sheets are older.
2. A group of 12: sheets, templates, their icons and their old records are read **from the database**, never from the page's lists: another window may
   have changed them.
3. `packageOf(…, itself)` makes the files (the same code as 🗄 Save to DB), `packages/put` saves the group; an icon put on the sheet since then counts as used.
4. The lists hear of the new files **once**, when the work ends or waits. Told after every group, the Upload tab listed 2,246 packages and drew 53 large pictures
   anew each time: the page went over 1 GB and 461 sheets needed more than 8 minutes instead of 20 seconds. The listing itself stood still for 1.2 s; now 0.1 to 0.2 s ([scan](scan-performance.md)).

A Web Lock (`iconsplitter.sheet-files`) lets only one window work.

## Owners and tests

`library/sheetfollow.ts` (state, Stop), `library/SheetsFollowLine.tsx` (the line), `svgBuilder/sheetfollower.ts` (the work), `svgBuilder/keptfiles.ts` (name and
texts), `actions/sheetdbsave.ts`. Tests: `svg_builder_sheets_follow` (real database code), `upload_text_fonts`, `svg_builder_save_to_db`, `stockupload_old_files`, `library_file_links`.
