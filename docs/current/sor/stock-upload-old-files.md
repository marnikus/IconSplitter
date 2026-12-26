# Upload — files older than the drawing (2026-12-26)

[Upload](stock-upload.md) · [Linked database](library-db-linked.md) · [Save to DB](library-save-to-db.md)

An approved icon that is changed goes to the database by itself, and every artboard draws it at once. The **finished files**
— the SVG and EPS of the icon, and of each sheet it is on — are made again only by the user. Until then they show the
older drawing. The user said yes to being told.

## Contract

- **On the row**: "⚠ Older than the icon's drawing — export it or 🗄 Save it to DB again"; on a sheet "a drawing on it".
- **Before a run**: "2 selected row(s) have files older than the approved drawing and are sent as they are".
- A sheet that shows a deleted icon says only that: it is not sent at all.
- **A warning, not a stop.** The older drawing was approved too. The factory and ⏱ Auto upload send such files as well.
- **Database mode only.** On Folders the tab does not know the current drawing without reading every icon's SVG.
- **What cannot be known is not said**: an icon the database does not have; a sheet whose files were made before this day,
  as its record does not name its drawings; a record with an old fingerprint (not `sha256:`).

## How it is known

- A drawing's **mark** is the first 16 letters of its SVG text's sha256. `icons/saved` gives it for every icon as the 4th value
  (~60 bytes an icon, `tools/bridge/library`).
- An icon's record has the whole hash of the SVG it was made of: `source.fingerprint`.
- A sheet's record names its drawings: `icons: { <icon id>: <mark> }`, the banner's icon too. Written by an export and by
  🗄 Save to DB (`lib/library/drawingmark.ts` `drawingsOf`).
- `library/drawings.ts` asks when the tab is shown, and after a saved icon for that icon only. `lib/stockupload/oldfiles.ts`
  compares and marks the list once (`olderThanDrawing`), beside the mark of a [deleted icon](svg-builder-deleted-icons.md).
- Changed settings, words or places on a sheet are not this note's matter: the builder's row says "↻ Changed · save to DB".

## Handles

`stock-old-files-<id>` (row), `stock-upload-old-files` (confirmation); `src/stockupload/FileStateNotes.tsx`.

## Tests

`stockupload_old_files` (the rule, a sheet's drawings, the real tab: row, confirmation, an icon saved now, Folders),
`svg_builder_save_to_db` (both ways of making a sheet write the marks the database has).
