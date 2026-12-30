# Upload — files older than the drawing (2026-12-26)

[Upload](stock-upload.md) · [Linked database](library-db-linked.md) · [Save to DB](library-save-to-db.md)

An approved icon that is changed goes to the database by itself, and every artboard draws it at once. The **finished files**
— the SVG and EPS — of each **sheet** it is on and of the **icon** itself [are made again by themselves](library-sheets-follow.md)
(2026-12-27, 2026-12-28). Until then they show the older drawing. The user said yes to being told.

## Contract

- **On the row**: "↻ The icon was changed — its files are made again by themselves", on a sheet "↻ An icon on it was changed — …". When they
  cannot be made, or it was stopped: "⚠ Older than the icon's drawing — reason" with **↻ Update**, which [makes its files again](library-file-links.md); on a sheet "⚠ Older than a drawing on it — reason".
- **Before a run**: "2 selected row(s) have files older than the approved drawing and are sent as they are".
- A sheet that shows a deleted icon, and a single icon that was declined, say only that: they are not sent at all.
- **A warning, not a stop.** The older drawing was approved too. The factory and ⏱ Auto upload send such files as well.
- **Database mode only.** On Folders the tab does not know the current drawing without reading every icon's SVG.
- **What cannot be known is not said**: an icon the database does not have; a sheet whose files were made before this day,
  as its record does not name its drawings; a record with an old fingerprint (not `sha256:`).

## How it is known

- A drawing's **mark** is the first 16 letters of its SVG text's sha256. The database links each package to its icons and
  their marks, and answers which are not of the drawing now ([finished files linked to their icon](library-file-links.md)).
- An icon's record has the whole hash of the SVG it was made of: `source.fingerprint`.
- A sheet's record names its drawings: `icons: { <icon id>: <mark> }`, the banner's icon too. Written by an export and by
  🗄 Save to DB (`lib/library/drawingmark.ts` `drawingsOf`).
- `library/filelinks.ts` asks when the tab is shown and after each save. `lib/stockupload/oldfiles.ts` marks the list
  (`olderThanDrawing`, `iconDeclined`), beside the mark of a [deleted icon](svg-builder-deleted-icons.md).
- Changed settings, words or places on a sheet are not this note's matter: the builder's row says "↻ Changed · save to DB".
- **↻ Changed only** (`stock-changed-only`, 2026-12-30) lists just these rows: [Changed filter](list-changed-filter.md).

## Handles

`stock-old-files-<id>` (row), `stock-old-files-update-<id>`, `stock-upload-old-files` (confirmation); `src/stockupload/FileStateNotes.tsx`.

## Tests

`stockupload_old_files` (the rule, a sheet's drawings, the real tab: row, confirmation, an icon saved now, Folders),
`svg_builder_save_to_db` (both ways of making a sheet write the marks the database has).
