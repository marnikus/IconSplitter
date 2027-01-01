# Whatever is changed is saved by itself (2027-01-01)

[Save to DB](library-save-to-db.md) · [files follow their icons](library-sheets-follow.md) · [a text names its files](upload-auto-name.md) · [Changed filter](list-changed-filter.md)

User, with rows that said "↻ Changed · save to DB": *"some changes require the approve to DB resaving. do not ask user do this. if any
changes on artboards made resave it automatically in DB. Including changing in any parts of work, also in metadata or text in banner"*.

On 🗄 Database the **finished files** (SVG + EPS) of an artboard follow every change of it, 2 seconds after the last one. Nothing is pressed.

| Changed | Its files |
|---|---|
| a sheet: banner words, look, its template, the icons on it and their places, accepted text, file name, the builder's ⚙ export formats | made again from the sheet as it is now |
| an icon in SVG to upload: file name, its own look, the look for all | made again with both; their text stays |
| an icon's accepted text | [saved with the text](upload-auto-name.md) |
| a sheet changed **outside the app** (another program wrote into the database) | made again when the SVG builder has read its lists |

- **Compared, not counted.** What the files were made from is compared with what there is now (`sheetState`, `sheetMark`, settings
  mark, name), so it does not matter where a change was made, and one that is taken back is no change.
- **A draft of a text** (typed, or not valid) reaches neither the files nor their name before ✓ Accept; the row does not ask because of it.
- **A name made from the older text** follows also when the text was changed outside the app (the files still know the older one:
  `namedAfterFiles`). A typed name and the name of an item a stock has stay.
- **Never finished = never touched.** A sheet that says "Not in DB · save" is finished by the user: from then on it follows.
- **The row** says "↻ Saving by itself" until then. "↻ Changed · save to DB" is left for what the user stopped, "Not saved — reason" with the
  button for files that cannot be made; they are tried again after the next change. ↻ Changed filters list these only.
- The line above the lists says how many wait ("1 changed sheet · 2 icons with another name or look"), with Stop and Go on.
- No bar for one or two, no message: nobody asked for it. The journal has a line.

## The Upload tab gives back

A text (Accept & embed) or a name given on the Upload tab was in the files alone. Made again from the sheet, they would get the older ones
back, so both go into the sheet too (`stockupload/giveback.ts` → `svgBuilder/sheettakes.ts`, the builder open or not), and an icon's
text into its row and the app's memory of texts.

## How

The worker is the one of [changed icons](library-sheets-follow.md) (`library/filefollower.ts`): the same order, groups, rest of the page, window lock,
Stop, and the last look at the database right before new files are sent.

| Step | Where |
|---|---|
| A tab says that something moved; 2 s after the last time the worker looks | `filefollow.ts` `filesEdited`, `editTiming` |
| Which are due: the page's notes first, then the database is asked about those | `svgBuilder/editedsheets.ts`, `upload/editedicons.ts` (`FilesMaker.edited`) |
| A sheet's files, and what they keep | `sheetfollower.ts` (the lists are pushed first, then read from the database), `keptfiles.ts` |
| An icon's files | `upload/filesupdate.ts` `readFilesUpdate(…, edited)` |
| What a row says | `artboardDbState`, `rowDbState`: state `saves` |

- **No circle:** saved as it is now and still "changed" → the reason is on the row, it is not tried again until it changes.
- **Two windows:** one with older settings than the stored ones saves no icon (`settingsAreStored`); sheets are made from the database.
- Only a tab that was opened knows its changes; the worker itself runs on every tab.

Tests, with the real database code: `svg_builder_saves_itself`, `upload_saves_itself`, `svg_builder_names_by_text`, `svg_builder_sheets_follow`. By hand
(stopped): `svg_builder_save_to_db`, `upload_save_to_db`.
