# Invert selection and multi-choice filters — every list tab (2026-11-06)

[Shared shell](shared.md) · [list search](list-search.md) · [RULE 25](../rules/BEHAVIOR.md#rule-25)

## One set of selection controls (2026-12-27)

User, on the SVG builder: *"it should have exact same features as other tabs … use code reusing."*
`ui/SelectionControls.tsx` is the selection half of **every** list's bar: header checkbox, "N selected across N …", Select all visible, ⇄ Invert, 🎲 Select random
and Deselect all. A new list uses it too. The builder's **Saved templates** and **Final artboards** have it too
(`svgBuilder/SheetListSelection.tsx`; rules and undo step `builderRows` in `svgBuilder/rowchecks.ts`): "N selected" counts the shown checks, a check of a hidden
artboard is kept, and Undo of a check opens no other sheet on the stage. Test: `svg_builder_selection_controls`.

## Invert selection

Every list tab's bulk bar has **⇄ Invert** beside "Select (all) visible":
each **visible** row flips (checked ↔ unchecked); checks hidden by filters
stay, the header checkbox's scope rule. One undoable step, recorded through
the tab's own selection entry (`batchChecked`, `checked`, `svgChecked`,
`uploadChecked`, `stockUploadChecked`, `builderChecked`, `builderRows`).

| Part | Where |
|---|---|
| The rule: `invertChecked(checked, visibleIds)` (newly checked keep visible order) | `lib/reviewselect.ts` |
| One button, one handle pattern `<prefix>-invert-selection` (`batch`, `v2`, `svg`, `upload`, `stock`, `builder-templates`, `builder-artboards`) | `ui/InvertButton.tsx` |
| Tab actions `invertVisible` | `batch/useBatchSelection.ts`, `selectionv2/useSelectionV2.ts`, `svg/actions.ts`, `upload/uiactions.ts`, `stockupload/selectionactions.ts`, `svgBuilder/rowchecks.ts` |

Batch inverts only its selectable rows (`selectableIds`), as Select visible does.

<a id="shown-selection"></a>

## The selection follows the filter (the two upload tabs, 2026-12-08)

Bug: 1156 rows were checked, a filter narrowed the list, and the bar still
said *1156 selected* — Upload, Rename, Remove, Get data and the badge buttons
would act on rows nobody could see, until *Deselect all*. Cause: the tabs
handed the stored checks to every count and action.

Now the selection is the checked rows that are **shown**
(`shownChecks(checked, visibleIds)`, `lib/reviewselect.ts`), computed once
(`ui/useShownChecks.ts`) in each tab's hook and handed to every
count, button and action. A check on a hidden row is kept in the store (so a
mistyped search loses nothing, and Undo stays exact) and counts again when its
row is shown; *Deselect all* still clears every check. Also true when a row
leaves the list by itself (it got the badge the filter excludes). Tests:
`selection_follows_filter.test.ts`, `stockupload_ui`, `upload_ui`,
`random_select_ui`. Other tabs act on hidden checks too.

<a id="select-random"></a>

## Select random (the two upload tabs, 2026-11-08; the builder's lists, 2026-12-27)

They have **🎲 Select random** beside Invert: an integer
count field (min 2, default 2) and a button that REPLACES the checks with N
distinct random items. With no checks the pool is every row **shown**; with
checks the pool is only the shown checked items (2026-12-08: never a row a
filter hides). A count above the pool draws the whole pool (the field keeps the typed
request). Active/anchor stay; one draw is one undoable selection entry
(`uploadChecked` / `stockUploadChecked`). No provider or file work.

| Part | Where |
|---|---|
| Count normalization, pool choice, capped draw, toast line | `lib/randomselect.ts` |
| The ONE Fisher–Yates order (also Getty batches via re-export) | `lib/randomorder.ts` |
| Button + draft count + scope line; handles `<prefix>-select-random`, `<prefix>-random-count`, `<prefix>-random-scope` (`upload`, `stock`) | `ui/RandomSelectControl.tsx` |
| Tab actions `selectRandom` | `upload/uiactions.ts`, `stockupload/selectionactions.ts` |

The count is local UI state, not a persisted preference. Tests:
`random_select.test.ts`, `random_select_ui.test.tsx`.

## Multi-choice filters

Every **filter** dropdown is a checkbox menu: pick one value, several
(Generate SVG: *Generating + Generated*; Review: *Pending + Regenerated — new
review*) or **All**. A row passes when it matches **any** picked value; the
button says what is picked. Sort dropdowns stay single-choice.

**Invert** (2026-12-08) is a checkbox next to the All option of every such
dropdown. It keeps the ticks and shows the rows that match **none** of them:
tick *Adobe Stock*, tick Invert, and the list is everything that is not Adobe
Stock (the button says *Not Adobe Stock*). It is a mode, not a ticked
complement: a row with Adobe and another badge is left out too, rows with no
badge stay, and a badge made later needs no new tick. Nothing ticked = nothing
to invert (the box is disabled); unticking the last option or picking All ends
it. An inverted filter is remembered like any other.

| Part | Where |
|---|---|
| Value = the "all" value, ONE value (the old shape — stored filters and history entries stay valid) or a list; `anyOf`, `toggleMulti` (option order kept; none or every option = all), `parseMulti` (unknown values dropped, RULE 13), `dropFromMulti`, `multiText` | `lib/multifilter.ts` |
| One dropdown: first option = all; handles `<testid>` (button), `<testid>-menu`, `<testid>-opt-<value>`, `<testid>-invert`; Escape / outside press closes | `ui/MultiSelect.tsx` |
| Inverted value `{ not: [...] }`: `isInverted`, `invertMulti`, `anyOf` (none of the picks), `parseMultiWhere` (the one stored-value parser; keeps `not`). Hand-written tests follow it: Generate SVG style (`inStyle`), added folders (`inFolders`). Tests: `multi_filter_invert.test.tsx` | `lib/multifilter.ts`, `lib/svglist.ts`, `lib/foldermembers.ts` |
| Batch status + review (`parseBatchFilter`) | `lib/batchfilter.ts`, `batch/BatchFilterGrid.tsx` |
| Selection V2 status + pairing (`parseFilter`, history labels) | `lib/reviewfilter.ts`, `selectionv2/FilterGrid.tsx` |
| Generate SVG generation + review | `lib/svglist.ts`, `svg/SvgListFilters.tsx` |
| SVG to upload package + metadata + badge | `upload/rowlist.ts`, `upload/UploadControls.tsx`, `upload/UploadRowBadgeFilter.tsx` |
| SVG builder Final artboards: Metadata (none / draft / edited / invalid / accepted), Exported, Icons (every cell filled / has empty cells / no icons — cells as the picture shows them, `lib/svgBuilder/artboardcells.ts`, 2026-12-26: a big icon over 2 × 2 is one cell, an icon the library does not have leaves its cell empty; the row's "18/18 icons" counts the same way), Number of icons (2026-12-27: any, or the numbers there are; the row's first number, `lib/iconcount.ts`), File name (upload name set / working name), Search (name, banner title, id, template, upload file name, folder, metadata text) — 2026-12-08. The bar sits above the list head; a template with no match is not drawn; the header checkbox, gestures and bulk buttons use the shown rows; `N of M shown`. **Sort** (template order / most / fewest icons first): inside each template, and the templates by their first artboard; it hides nothing, × Clear filters keeps it, the stage strip follows it with Filter previews on. ✓ Accept metadata never stops at a failing artboard: it is marked `invalid` with its rule violations (`acceptAllValid`, text kept), its row shows ⚠ and the reason, and ⚠ N invalid in the bar shows only those | `lib/svgBuilder/artboardfilter.ts`, `svgBuilder/artboardview.ts` (`artboardGroups`, `listedArtboardCount`), `svgBuilder/SvgBuilderArtboardFilters.tsx` |
| Upload format + badge; both upload tabs share `rowMatchesBadges` / `badgeFilterOptions`; a deleted badge leaves the picks | `stockupload/rowlist.ts`, `stockupload/StockUploadControls.tsx`, `lib/upload/rowbadge.ts` |

## Remembered across a reload

Every list tab keeps the view it was left with: Batch (`lib/batchprefs`) and
Selection V2 (`lib/session`) already did; Generate SVG, SVG to upload and
Upload now store their filters (one value or several), the search text, the
sort and Generate SVG's direction in `state/listviewstore.ts`
(`iconSplitter.{svg,upload,stockUpload,svgBuilder}.listView.v1`), each read back through
the tab's own parser (`svg/listview.ts`, `upload/listview.ts`,
`stockupload/listview.ts`, `svgBuilder/listview.ts`; the builder's artboard filters in
`iconSplitter.svgBuilder.artboardsView.v1`, `svgBuilder/artboardfilterstore.ts`; unknown values → the default, RULE 13). Clear
filters resets and that is saved too. Tests: `list_view_persist.test.tsx`.

Test helper `tests/helpers/multiselect.ts` `pickOnly` sets one value the way
the old single-choice select did.

## Tests

`invert_selection.test.ts`, `multi_filter.test.tsx`, `svg_builder_artboard_filter.test.ts`,
`svg_builder_artboard_filter_ui.test.tsx`.
