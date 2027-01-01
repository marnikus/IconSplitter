# Finished files follow their icons (2026-12-27 sheets, 2026-12-28 single icons, 2027-01-01 the first files)

[Linked database](library-db-linked.md) · [Save to DB](library-save-to-db.md) · [Finished files linked to their icon](library-file-links.md) · [Upload: older files](stock-upload-old-files.md)

User: *"why does it ask me to update the sheet in the builder after an icon is changed? It is already in the DB and all icons are linked; why does it not do so
automatically?"*; *"it should also automatically update single artboards created in SVG to upload"*. 2027-01-01: *"it should start updating artboards as soon as
the icon relevant to this artboard was triggered … or if removed update to missing and need to rebuild it"*.

On 🗄 Database a sheet draws its icons as they are now. **Finished files** (SVG + EPS, what a stock gets) are made again by themselves too when the icon was
changed: those of a **sheet** it is on, and those of the **icon alone**, made in SVG to upload. Nobody has to press anything.

## The first files of an approved icon (2027-01-01)

User: *"If this icon is approved then it should save itself. If not it should remove itself. Why is it some in-between?"* Before, an approved icon had finished files
only after somebody pressed 🗄 Save to DB or Export; 3,050 of 4,548 had none and said "Not in DB · save". Now there are two states only: approved = the icon **and**
its SVG + EPS are in the database; not approved = [both are gone](library-icon-leaves.md).

- Made like 🗄 Save to DB makes them: the settings SVG to upload has now (the icon's own ones included), the name given in the app. Text: what the app remembers for
  this very drawing, else the accepted text of the export record the icon came with, and that record's name (`packages/records` → `came`). No AI request; an icon
  without text is saved without, and no stock takes it until it has one ([metadata gate](stock-upload.md)).
- After the files of changed icons; the newest approval first. The row says "↻ Saving by itself", the line above the list how many there are.
- One whose EPS cannot be made (a `<use>` or a `<clipPath>` in the drawing) is tried once: the row says "Not saved — reason", the bar names it, ↻ Make tries again.
- Files taken out of an icon that stays approved are made anew. 📁 Folders: nothing is made.
- Copy of the user's database: 3,048 of 3,050 made, about 46 a second while the page rests, none while the mouse moves; all 356 accepted texts and names kept; the other
  2,537 finished files byte for byte the same. SVG to upload then opens in 1.9 s (before 0.9), Upload in 2.8 s (1.5), the longest standstill as before.

## Contract

- **Which files:** those that show an older drawing (`older`, `damaged`, `sheetOlder`, `sheetDeclined` in [the links](library-file-links.md)) and icons that have none (`none`). A sheet that
  never was finished is not touched. Nothing is asked of an AI and nothing is written into a folder.
- **Only the drawings change.** The files' name, title, keywords, accepted text and, for a single icon, every setting it was made with stay as the stock got
  them (`svgBuilder/keptfiles.ts`, `upload/filesupdate.ts`), so do id, badges and upload history. The files made before stay in 🕘 History.
- **The user's own edits** (a sheet's look, words, places; an icon's settings; another name) still go into the files with 🗄 Save to DB: the row says
  "↻ Changed · save to DB". Nothing else says so: while files are remade the row says "↻ Updating by itself" (no button, not in ↻ Changed only). An icon saved
  again with the same drawing, or under another id after the merge of double icons, is no change (`sheetMark`, below).
- **A declined or deleted icon:** its files [leave with it](library-icon-leaves.md); a sheet says "✗ Missing icon · rebuild" (the click opens it) until every cell has an icon, then its files are made again (`isOldSheet`).
- **Files that cannot be made** are tried once; the row and the bar say why, with ↻ Update for a single icon. Another change of the icon is a new try.
- **What the user did meanwhile wins:** right before new files are sent the database is asked once more; files removed, saved by hand or changed again since are
  left as they are.
- **At once, never felt:** up to 60 files begin 0.3 s after the change, also while the mouse moves; only not while a button is held or within 0.25 s of a
  click or a key. More than 60 wait until mouse, wheel and keyboard are still for 1.2 s (or the page is in the background). One by one, and it waits while an
  upload, an export, an import or a save runs (`lib/pagerest.ts`, `lib/runbusy.ts`). No reload of the page and no other database until a group is sent.
- **Words need the computer's fonts**, and Chrome gives those to a page in front only: until it was seen once after a reload, the sheets of a page in the
  background wait (`textFontsReady`, `lib/upload/textoutline.ts`; a refusal is never remembered as a missing font). Single icons have no words and do not wait.
- **Stop / Go on** in one line above the lists: `{upload,stock,builder}-files-follow`, `-stop`, `-go` (the builder's counts sheets alone). Longer work also has a
  counted bar (`files-follow`), from the first file on.
- What became old while the app was closed is made when it opens. After a refusal of the database it is tried again in a minute.
- Rehearsed on copies of the user's database: 461 sheets; 151 icons with 295 sheets in 30 s. Names, words inside both files, settings, badges, uploads and all
  other packages the same as before; the longest standstill 0.13 s. 2027-01-01, the mouse moving all the time: an icon with 18 sheets, first file after 0.6 s, all
  19 after 2.3 s, longest standstill 0.11 s.

## How

`library/filefollower.ts`, started by the shell (`Workbench.tsx`) on every tab; no other tab need have been opened.

1. `onLibraryChanged` → 0.3 s → `POST /library/packages/links` says which files are older. Icons come first, then sheets, then first files
   (`KINDS`; a kind that waits lets the others go); asked again before every group. A change during the work starts one more round.
2. A group of 12 of one kind: what they are made from is read **from the database**, never from the page's lists: another window may have changed them.
3. Each kind has its maker (`FilesMaker`): `iconFiles` (`upload/filesupdate.ts`, the same as ↻ Update) and `sheetFiles` (`svgBuilder/sheetfollower.ts`, the same as
   🗄 Save to DB; an icon put on the sheet since then counts as used). `packages/put` saves the group.
4. The lists hear of the new files **once**, when the work ends or waits. Told after every group, the Upload tab listed 2,246 packages and drew 53 large pictures
   anew each time: the page went over 1 GB and 461 sheets needed more than 8 minutes instead of 20 seconds. The listing itself stood still for 1.2 s; now 0.1 to 0.2 s ([scan](scan-performance.md)).
   While more than 60 are made they hear at most once a minute. Text typed in SVG to upload and not accepted yet outlives the new list (`statemodel.ts` `withEdits`).
5. While it waits, a new change is asked about at once: an icon does not wait for a sheet that waits for its fonts.

**What a row says** (`svgBuilder/artboarddbstate.ts`): missing icon → not saved → updating by itself (`filesNow` of `library/filelinks.ts`) → the sheet's key. A
key that differs only by an icon's file time or id is checked by `sheetMark`: look, icon ids (merged ids resolved), words, file name and formats, made alike by
the helper (`library/sheetmarks.mjs`, sent with `packages/saved`) and the app (`sheetMarkOf`). Before, 746 of the user's 1,041 sheets said "Changed" wrongly: 650
with a removed icon, where saving could only fail, and 96 with nothing changed. Now none.

A Web Lock (`iconsplitter.finished-files`) lets only one window work.

## Owners and tests

`library/filefollow.ts` (state, Stop), `library/FilesFollowLine.tsx` (the line), `library/filefollower.ts` (when), the two makers (how), `svgBuilder/keptfiles.ts` (a
sheet's name and texts). Tests: `library_first_files`, `library_icons_follow`, `svg_builder_sheets_follow` (all with the real database code), `upload_text_fonts`,
`svg_builder_save_to_db`, `stockupload_old_files`, `library_file_links`.
