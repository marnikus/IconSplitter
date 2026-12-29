# Created From–to filter and created sort (2026-12-29)

[Filters](list-selection-filters.md) · [sorting](list-state-sorting.md) · [list search](list-search.md)

User: *"add in tabs new sorting option (date creating - range to sort group of created icons)"*. Asked, they chose
a **From–to date filter** in **SVG to upload**, **Upload (FTPS)** and the **SVG builder** (Final artboards).

## The rule (`lib/createdrange.ts`, `lib/createdtime.ts`)

- A range is `{ from, to }`: local calendar days `YYYY-MM-DD`, both inclusive; `null` = an open end; both null = any.
- A row whose created time is outside the range is hidden. A row with **no** created time is in no range: hidden
  while a range is set, shown when it is "any".
- Stored values are parsed by `parseCreatedRange` (RULE 13): not an object → any; an end that is not a real day
  (`2026-02-30`, `20261228`, a number) is dropped alone; **From after To is swapped**, never an empty list.
- Typing in the popover (`editRange`): the end typed **wins** — a From after To moves To to it, a To before From moves
  From to it (a swap there would turn 1–5 → From 10 → To 15 into 5–15).
- Quick picks from an injected `now`: Today, Yesterday, Last 7 days, Last 30 days (today counted), This month, All time.
- The button says `createdLabel`: "Created: any", "Created: today", "Created: yesterday", "Created: 20–28 Dec 2026",
  "Created: 20 Nov – 28 Dec 2026", "Created: from 20 Dec 2026", "Created: until 28 Dec 2026" (fixed month names, no locale).
- **Sort** `created-newest` / `created-oldest` ("Newest created first" / "Oldest created first", `CREATED_SORT_OPTIONS`):
  `compareCreated` puts a row with no time last both ways; ties keep the list's usual order (path / name / template).
- `svgCreatedAtOf`, `firstTime`, `fingerprintTime` moved here from `svg/rowmodel.ts`: Generate SVG's "SVG created"
  order and these three tabs read ONE definition.

## What "created" is, per tab

| Tab | Created time | Read from |
|---|---|---|
| SVG to upload | the shown SVG version's own file time, else when its run finished, else when it was asked for (the `svg-created` rule) | `UploadRowSource.createdAt`, set by `collectPair` (`upload/discovery.ts`) from the version it lists; on 🗄 Database the drawing's file time (`fingerprintTime(asset.fingerprint)`, `library/iconroot.ts`) — the database keeps no version runs |
| Upload (FTPS) | the package's source SVG version, same rule; when no pair file is found (a sheet, an export folder picked alone, a scan kept from before) when the package was made | `SourcePair.created` (version → ms) from the pair files the scan already reads (`stockupload/sourcepairs.ts`), picked by `record.source.version` into `ExportedItem.createdAt` (`lib/stockupload/discovery.ts`); fallback `record.timestamps.committedAt` — `itemCreatedAt` in `stockupload/rowlist.ts` |
| SVG builder, Final artboards | the artboard's own creation time | `FinalArtboard.created` |

No new file reads and no schema change.

## In each tab

It is a FILTER beside the tab's other filters and goes through their machinery: "N of M shown" (Upload: the
*shown* / *exported* chips), the selection is the shown checks (`shownChecks`), the header checkbox, ⇄ Invert and
🎲 Select random act on shown rows, × Clear filters (Upload: Reset filters) resets it, and it is remembered in the
tab's list-view store, read back by the tab's own parser — saved in the database like every store
([state database](state-database.md)):

| Tab | Store / parser | Filter field | Sort |
|---|---|---|---|
| SVG to upload | `iconSplitter.upload.listView.v1`, `upload/listview.ts` | `filter.created` | `upload-sort` (had no created order before, although [sorting](list-state-sorting.md#created-time-orders-2026-11-02) listed it) |
| Upload (FTPS) | `iconSplitter.stockUpload.listView.v1`, `stockupload/listview.ts` | `filter.created` | `stock-sort` |
| Final artboards | `iconSplitter.svgBuilder.artboardsView.v1`, `parseArtboardFilter` | `created`; counts in `isFilteringArtboards` | `builder-artboard-sort`; × Clear filters keeps the order |

Filter changes in these tabs are not undo entries (checked: `upload/uploadundo.ts`, the stock model, `keepArtboardFilter`
record none), so the range is not one either. An upload **factory line** never keeps a range (`lineFilter` in
`stockupload/factorymodel.ts`, made or read back): "＋ Add current filter" would freeze one week's days on a line that
has no control to see them. SVG to upload's scan key includes `createdAt`, so a version's new time is committed.

## The control (`ui/CreatedRangeFilter.tsx`)

A button with the label (title = the whole label) opens a small popover: the quick picks, two `<input type="date">`
(From, To) and Clear. Escape or a press outside closes it (`ui/usedismiss`). Styled like `ui/MultiSelect`.

| Handle | `<prefix>` |
|---|---|
| `<prefix>-created-range` (button, `data-any`), `-menu`, `-from`, `-to`, `-pick-<today\|yesterday\|last7\|last30\|month\|all>`, `-clear` | `upload`, `stock`, `builder-artboard` |

## Not done

- The builder's **icon library** has a search, category chips and a folder dropdown but no shared filter bar
  ("N of M shown", Clear filters, Sort), so it got no Created filter.

## Tests

`created_range` (parse, day edges, picks with a fixed `now`, labels, created times, compare),
`created_range_upload_ui`, `created_range_stock_ui`, `created_range_builder_ui` (range hides rows, N of M,
selection follows, Clear resets, remembered, created sort), `list_view_persist`.
