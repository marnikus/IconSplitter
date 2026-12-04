# Upload: Styles filter (sheets and single-object styles)

[Upload](stock-upload.md) · [selectors](../selectors/stock-upload.md)

Owner: `src/lib/stockupload/itemstyle.ts` (pure), `src/stockupload/rowlist.ts`
(`StockListFilter.style`), `listview.ts` (remembered, validated on read),
`StockUploadControls.tsx` (the list). Tests: `tests/stockupload_style_filter.test.ts`,
`tests/stockupload_ui.test.tsx` ("filters by Styles").

Added 2026-12-04 (user): filter the Upload list by style, as one checkbox
list that combines sheets and single objects in different styles; the styles
come from the list by themselves.

## What a package is

- **Sheet:** an SVG builder artboard package — its folder is under
  `_artboard_sheets`, or its `export.json` source SVG lies in its own
  `export/` folder (how the builder records a sheet, so a sheet folder opened
  on its own still counts).
- **Single object:** any other package. Its style is in its pair id,
  `<id>~<style>`, as in SVG to upload; no `~` = **Line stroke** (`base`).

## The list (`stock-filter-style`)

- Options: **All styles**, **Sheets** (only when the list has a sheet),
  **Line stroke** (when there is one), then every other style found, by name
  (`colored_wiggle` → "Colored wiggle"). A style picked earlier that the list no
  longer has stays listed, so it can be unchecked.
- One pick shows that kind; several picks show all of them together.
- **Reset filters** sets it back to All styles. The pick is remembered with the
  other filters (`iconSplitter` list view, `style`).
- The Sheets key is `:sheets`; a colon never appears in a style name.

Sheets are not split by the styles of the icons on them.
