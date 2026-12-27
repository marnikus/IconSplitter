# Finished files follow their icons (2026-12-27 sheets, 2026-12-28 single icons)

[Linked database](library-db-linked.md) · [Save to DB](library-save-to-db.md) · [Finished files linked to their icon](library-file-links.md) · [Upload: older files](stock-upload-old-files.md)

User: *"why does it ask me to update the sheet in the builder after an icon is changed? It is already in the DB and all icons are linked; why does it not do so
automatically?"*; *"it should also automatically update single artboards created in SVG to upload"*.

On 🗄 Database a sheet draws its icons as they are now. **Finished files** (SVG + EPS, what a stock gets) are made again by themselves too when the icon was
changed: those of a **sheet** it is on, and those of the **icon alone**, made in SVG to upload. Nobody has to press anything.

## Contract

- **Which files:** those that show an older drawing (`older`, `damaged`, `sheetOlder`, `sheetDeclined` in [the links](library-file-links.md)). What never was finished is not
  touched. Nothing is asked of an AI and nothing is written into a folder.
- **Only the drawings change.** The files' name, title, keywords, accepted text and, for a single icon, every setting it was made with stay as the stock got
  them (`svgBuilder/keptfiles.ts`, `upload/filesupdate.ts`), so do id, badges and upload history. The files made before stay in 🕘 History.
- **The user's own edits** (a sheet's look, words, places; an icon's settings; another name) still go into the files with 🗄 Save to DB: the row says
  "↻ Changed · save to DB".
- **A declined or deleted icon:** its files [leave with it](library-icon-leaves.md); a sheet waits until every cell has an icon, then its files are made again (`isOldSheet`).
- **Files that cannot be made** are tried once; the row and the bar say why, with ↻ Update for a single icon. Another change of the icon is a new try.
- **What the user did meanwhile wins:** right before new files are sent the database is asked once more; files removed, saved by hand or changed again since are
  left as they are.
- **Never felt:** it works while the mouse, the wheel and the keyboard are still for 1.2 s (or the page is in the background), one by one, and waits while an
  upload, an export, an import or a save runs (`lib/pagerest.ts`, `lib/runbusy.ts`). No reload of the page and no other database until a group is sent.
- **Words need the computer's fonts**, and Chrome gives those to a page in front only: until it was seen once after a reload, the sheets of a page in the
  background wait (`textFontsReady`, `lib/upload/textoutline.ts`; a refusal is never remembered as a missing font). Single icons have no words and do not wait.
- **Stop / Go on** in one line above the lists: `{upload,stock,builder}-files-follow`, `-stop`, `-go` (the builder's counts sheets alone). Longer work also has a
  counted bar (`files-follow`), from the first file on.
- What became old while the app was closed is made when it opens. After a refusal of the database it is tried again in a minute.
- Rehearsed on copies of the user's database: 461 sheets; 151 icons with 295 sheets in 30 s. Names, words inside both files, settings, badges, uploads and all
  other packages the same as before; with the mouse moving nothing is made, at rest the longest standstill is 0.13 s.

## How

`library/filefollower.ts`, started by the shell (`Workbench.tsx`) on every tab; no other tab need have been opened.

1. `onLibraryChanged` → 1.2 s → `POST /library/packages/links` says which files are older. Icons come first, then sheets; asked again before every group.
2. A group of 12 of one kind: what they are made from is read **from the database**, never from the page's lists: another window may have changed them.
3. Each kind has its maker (`FilesMaker`): `iconFiles` (`upload/filesupdate.ts`, the same as ↻ Update) and `sheetFiles` (`svgBuilder/sheetfollower.ts`, the same as
   🗄 Save to DB; an icon put on the sheet since then counts as used). `packages/put` saves the group.
4. The lists hear of the new files **once**, when the work ends or waits. Told after every group, the Upload tab listed 2,246 packages and drew 53 large pictures
   anew each time: the page went over 1 GB and 461 sheets needed more than 8 minutes instead of 20 seconds. The listing itself stood still for 1.2 s; now 0.1 to 0.2 s ([scan](scan-performance.md)).
5. While it waits, a new change is asked about at once: an icon does not wait for a sheet that waits for its fonts.

A Web Lock (`iconsplitter.finished-files`) lets only one window work.

## Owners and tests

`library/filefollow.ts` (state, Stop), `library/FilesFollowLine.tsx` (the line), `library/filefollower.ts` (when), the two makers (how), `svgBuilder/keptfiles.ts` (a
sheet's name and texts). Tests: `library_icons_follow`, `svg_builder_sheets_follow` (both with the real database code), `upload_text_fonts`,
`svg_builder_save_to_db`, `stockupload_old_files`, `library_file_links`.
