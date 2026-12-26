# Upload — all files of an icon or none (2026-12-25)

[Upload owner](stock-upload.md) · [handles](../selectors/stock-upload.md) · [factory](stock-upload-factory.md) · [123RF](stock-upload-123rf.md) · [router](../README.md)

User: "it never upload without having all parts … if something missing give an error for this row item. Uploaded only that
full only", with 123RF's page refusing ten artboards that had arrived as an EPS alone.

## Contract

- **What a stock needs** = the formats chosen for it in the [Stocks preset](stock-upload-target-options.md), else the ones for all
  stocks. A package that lacks one of them is not sent to that stock, not even in part. Other stocks are not affected.
- **One rule for ⇪ Upload, the factory and Auto upload**: they share `buildStockUploadPlan`, which asks `missingFormats`
  (`src/lib/stockupload/filegate.ts`). A ZIP is packed on the way, so it is missing only when there is nothing to pack.
- **A missing JPG is made for the upload** (2026-12-25, user: "if EPS exists or SVG … you are able to create this JPG … with
  metadata in, than upload it, than delete it"). Every package with an SVG has one: `fileFor` answers with `drawnFrom`, and
  `readTask` (`src/stockupload/transferpayload.ts`) draws it when its icon's turn comes, for FTP, SFTP and both Getty ways. Size,
  quality, background and metadata are those of an export (`library/packagejpeg.ts`; the size is the SVG's, `sheetpicture.ts`). It
  stays in memory and is never written, so nothing has to be deleted. The confirmation says how many; Upload history shows the SVG.
- **A PNG is no JPG** for 123RF and Getty Images: there the JPG is drawn too. The other stocks take the PNG as before.
- **The row says it** (`MissingFilesNote.tsx`): "✗ No JPG — it will not be uploaded to 123RF", for every stock that is ticked or has an
  upload factory, unless the row already has that stock's badge. For a JPG this means: no SVG either. Its tooltip says what to export.
- **The confirmation names them** per stock; when nothing complete is left it does not open and the reason is shown. A
  factory line counts them ("2 without JPG") and draws others.
- **Files that lost parts of the drawing** in an old export count as missing for every stock; the row says that instead
  ([reading paths](upload-path-reading.md)).
- **While sending** (`icontransfer.ts`): all files of an icon are read before its first one goes. A file that is gone by
  then, or a first file the stock refuses, keeps the rest of that icon here ("not sent: …").
- **Cancel** finishes the icon under way and starts no other.
- **The stock's badge comes only when every file arrived** (`statusflush.ts`). An icon of which only some arrived is "partial" in
  the history, has no badge, and is drawn again.

## Artboards

A sheet that [shows a deleted icon](svg-builder-deleted-icons.md) goes to no stock.

An artboard's export folder has an SVG, an EPS and a PNG, never a JPG: its JPG is always drawn, at the artboard's own size.

## Known limits

- A JPG is drawn from an SVG only, not from an EPS; a missing EPS is not made. Of 3,416 packages on the user's disk
  (2026-12-25) all had an SVG and 11 had no EPS.
- The confirmation counts a drawn JPG as 2 MB (three real ones had 1.5–1.9 MB); its real size is known only when it is drawn.

- If the second file of an icon breaks on the way (also after its one retry), the first is already at the stock. The row then has
  no badge, and the next upload replaces it under the same name.

## Tests

`stockupload_file_gate` (plan, factory, sending), `stockupload_drawn_jpg` (the made JPG on every way), `stockupload_file_gate_ui` (the real tab).
