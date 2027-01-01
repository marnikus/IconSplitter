# A text names its files by itself (2027-01-01)

[Upload file naming](upload-rename.md) · [metadata acceptance](upload-metadata-acceptance.md) · [sheet metadata](svg-builder-metadata.md) · [every change saves itself](library-saves-itself.md)

User: *"as soon as the sheet or single artboard has metadata it should be renamed automatically to file name without process it by
clicking"*.

The name is the one **✎ Rename for upload** makes from Title + Description (`buildUploadName`). It is there the moment the text is:

| Where | When | The finished files on 🗄 Database |
|---|---|---|
| SVG to upload | an answer of the AI is accepted, ✓ Accept (row or selection) | made again with text and name by themselves; the row says "Saving…" meanwhile |
| SVG builder (sheets, single artboards) | generated, edited, ✓ Accept, ✓ Save artboard | [made again by themselves](library-saves-itself.md) once the text is **accepted**; a sheet that never was finished is not finished by this |
| Upload | Accept & embed | the embedded files are renamed at once |
| A text that came another way (database, another window, before 2027) | the list is read, on 🗄 Database | the same |
| The [first files](library-sheets-follow.md) of an approved icon | when they are made | carry the name |

On 📁 Folders the name is there as well, and the next export uses it; nothing is exported unasked.

## Which names stay

| Name | Why |
|---|---|
| typed by the user (✎ File name) | it was not made from a text of the item: neither equal to one nor its cut beginning (60 letters or more, [path limit](upload-export-paths.md)) |
| of an item a stock has | the stock's page and the submit robots know the files by it. A failed upload does not count (`stockupload/sentitems.ts`) |

All others follow the text when it changes. Files can lose their text and keep the name made from it (709 icons on 2026-12-26): the text the
icon itself came with (`UploadRowSource.words`) then says that the name was not typed. ↺ Reset to the work name does not last while the item has an accepted text: type a
name to keep another one.

## How

| Rule | Where |
|---|---|
| The one decision, pure | `lib/upload/textname.ts` `nameAfterText` |
| Icons: asked before the new text is remembered; a bulk accept is one write of the names | `upload/rownames.ts`, `metaaccept.ts`, `metabatch.ts` |
| Icons' files: during a long run too (24 texts or 30 s are one save) and after Cancel, because the app remembers 512 texts only; never beside an export the user started; no bar, a word only when something was not saved | `upload/textsave.ts` `textSaver`, `dbsave.ts` `runDbSave(…, { quiet })` |
| Sheets: the name is part of the sheet and moves with each edit; the name store is written when the text is accepted, not at every key | `svgBuilder/textnames.ts` |
| A sheet's text changed outside the app: the files' own text says what its name was made from | `namedAfterFiles`, `svgBuilder/editedsheets.ts` |
| Upload tab | `stockupload/renameops.ts` `renameAfterText` |

- A draft or an invalid answer never reaches finished files: they keep the accepted text they have.
- An item under its working name is never uploaded ([gate](upload-rename-speed.md#the-upload-gate)). With names made by themselves the
  accepted text is what lets an item go, also into ⏱ Auto upload.
- Two items with the same title **and** description would share a name; in the user's database (5,583 packages) there is none.

Tests: `upload_text_name`, `upload_names_by_text`, `svg_builder_names_by_text` (the last two with the real database code),
`stockupload_names_by_text`.
