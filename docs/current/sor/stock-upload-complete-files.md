# Upload — all files of an icon or none (2026-12-25)

[Upload owner](stock-upload.md) · [handles](../selectors/stock-upload.md) · [factory](stock-upload-factory.md) · [123RF](stock-upload-123rf.md) · [router](../README.md)

User: "it never upload without having all parts … if something missing give an error for this row item. Uploaded only that
full only", with 123RF's page refusing ten artboards that had arrived as an EPS alone.

## Contract

- **What a stock needs** = the formats chosen for it in the [Stocks preset](stock-upload-target-options.md), else the ones for all
  stocks. A package that lacks one of them is not sent to that stock, not even in part. Other stocks are not affected.
- **One rule for ⇪ Upload, the factory and Auto upload**: they share `buildStockUploadPlan`, which asks `missingFormats`
  (`src/lib/stockupload/filegate.ts`). A ZIP is packed on the way, so it is missing only when there is nothing to pack.
- **A PNG is no JPG** for 123RF and Getty Images; the other stocks take it as before.
- **The row says it** (`MissingFilesNote.tsx`): "✗ No JPG — it will not be uploaded to 123RF", for every stock that is ticked or has an
  upload factory, unless the row already has that stock's badge. Its tooltip says where the file comes from.
- **The confirmation names them** per stock; when nothing complete is left it does not open and the reason is shown. A
  factory line counts them ("2 without JPG") and draws others.
- **While sending** (`icontransfer.ts`): all files of an icon are read before its first one goes. A file that is gone by
  then, or a first file the stock refuses, keeps the rest of that icon here ("not sent: …").
- **Cancel** finishes the icon under way and starts no other.
- **The stock's badge comes only when every file arrived** (`statusflush.ts`). An icon of which only some arrived is "partial" in
  the history, has no badge, and is drawn again.

## Artboards

An artboard's export folder has an SVG and an EPS, a PNG at most, never a JPG. From a folder it therefore cannot go to a stock
that needs JPG + EPS. 🗄 Save to DB in SVG builder and 🗄 Database in this tab: there the JPG is drawn from the SVG.

## Known limit

If the second file of an icon breaks on the way (also after its one retry), the first is already at the stock. The row then has no
badge, and the next upload replaces it under the same name.

## Tests

`stockupload_file_gate` (plan, factory, sending), `stockupload_file_gate_ui` (row, confirmation, factory in the real tab).
