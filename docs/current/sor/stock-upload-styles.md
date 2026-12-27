# Upload: Type, Styles and Number of icons (sheets, single icons, their styles)

[Upload](stock-upload.md) · [selectors](../selectors/stock-upload.md)

Owner: `src/lib/stockupload/itemstyle.ts` (pure), `src/lib/stockupload/discovery.ts`
(`sheetFactsAt`: a sheet's styles and number of icons), `src/stockupload/rowlist.ts`
(`StockListFilter.kind`, `.style`, `.iconCount`), `listview.ts` (remembered, validated on read),
`StockUploadControls.tsx` (the two lists). Tests:
`tests/stockupload_style_filter.test.ts`, `tests/stockupload_ui.test.tsx`
("filters by Type … and by Styles"),
`tests/icon_count_filter.test.ts`, `tests/stockupload_icon_count_ui.test.tsx`.

- 2026-12-04 (user): filter the Upload list by style, as one checkbox list.
- 2026-12-08 (user): "easily filter sheets only or single only, then between
  these types also filter the style it belongs to" — the type is its own filter
  and a style now applies to sheets too.

## What a package is

- **Sheet:** an SVG builder artboard package — its folder is under
  `_artboard_sheets`, or its `export.json` source SVG lies in its own
  `export/` folder (how the builder records a sheet, so a sheet folder opened
  on its own still counts).
- **Single icon:** any other package.

## Its styles

- A single icon's ONE style is in its pair id, `<id>~<style>`, as in SVG to
  upload; no `~` = **Line stroke** (`base`).
- A sheet's styles are those of the icons on it: the scan reads the
  `sheet.json` in the folder above the sheet's `export/` (`sheetStylesOf`: each
  icon id's style, once) into `ExportedItem.sheetStyles`. No file is read for a
  single icon. A sheet with icons of several styles answers to each of them.
- A sheet whose `sheet.json` is not there has NO known style: it is listed under
  All styles only — never guessed into Line stroke.

## Type (`stock-filter-kind`)

**All types**, **Sheets**, **Single icons**.

## Styles (`stock-filter-style`)

- Options: **All styles**, **Line stroke** (when the list has it), then every
  other style found on single icons or on sheets, by name (`colored_wiggle` →
  "Colored wiggle"). A style picked earlier that the list no longer has stays
  listed, so it can be unchecked.
- One pick or several: a package passes when ANY of its styles is picked.
- The two filters combine (AND): Sheets + Colored wiggle = the sheets holding
  colored-wiggle icons.
- **Reset filters** sets both back to All. Both are remembered with the other
  filters (`iconSplitter.stockUpload.listView.v1`: `kind`, `style`).
- A view saved while Sheets was an entry of the Styles list (key `:sheets`) still
  opens: the entry leaves the styles; when it was the only pick, Type = Sheets.

## Number of icons (`stock-filter-iconcount`, 2026-12-27)

User: "keep this number in DB tables so I can sort in filters by this, in Uploads and SVG builder tabs".

- **The number:** the entries of the sheet's `sheet.json` that are no empty cell (`ExportedItem.sheetIcons`, read with
  its styles: no extra file); a single icon is 1. The row says it under Formats ("18 icons", `stock-icons-<id>`). The
  database keeps the same as [`packages.icon_count`](library-db-sheets.md).
- **Filter:** Any number, then every number the list has, small to large; one or several, Invert. It combines with
  the others (AND) and is remembered with them (`iconCount`).
- **Sort:** *Most icons first* / *Fewest icons first*; equal ones follow the folders.
- A sheet whose number is not known (no `sheet.json`) matches no number and is last in both orders.
- A line of an [upload factory](stock-upload-factory.md) has the same filter (`factory-line-<k>-iconcount`) and says it in its text.
- Shared with the SVG builder: `src/lib/iconcount.ts`.
