# SVG builder — stage navigation, layout buttons, padding per side

Back to the [SVG builder contract](svg-builder.md).

## Figma-style navigation (2026-11-24)

Owners: `src/lib/svgBuilder/stagezoom.ts` (pure math), `src/svgBuilder/useStageNavigation.ts` (native listeners on `builder-canvas`; the zoomed page inside is the node with `data-stage-wrap`). Generate SVG's [small preview](svg-small-preview.md) uses the same hook.

- **Ctrl/⌘ + wheel** (or a trackpad pinch) zooms smoothly around the cursor: the artboard point under the pointer stays under it (`anchoredScroll`). One wheel notch ≈ 22 %, symmetric in and out; small trackpad deltas never stall. The browser's own page zoom is prevented (a non-passive native listener — React's wheel handler is passive).
- **Ctrl + Shift + wheel** steps through round percentages: 10 · 25 · 50 · 75 · 100 · 150 · 200 · 300 · 400 · 600 · 800 %. Windows reports a Shift-wheel in `deltaX`; both axes are read. A trackpad collects 50 px of travel per step.
- A **plain wheel** still scrolls the canvas and the artboard strip.
- **Middle mouse button held** = hand tool: the canvas scroll follows the pointer, cursor `grabbing` (`.bld-canvas.is-panning`). It is captured before any grip, so it never starts a resize/move, and Windows autoscroll is suppressed. Panning moves the canvas scroll, so it does something once the zoomed artboard overflows the stage (in Fit the whole artboard is already visible).
- Range 10–800 % everywhere: −/+ buttons, wheel, stored prefs (`clampStageZoom`, 0.001 precision). Any wheel zoom leaves Fit.

## Layout buttons on an open template (2026-11-24)

With a template or artboard open (`editingTemplateId` / `editingArtboardId`), Side banner / Top split / Plain grid / Line banner apply `applyPresetLayoutOnly`: only the banner type changes — `position`, `style`, `size`, `hero`, `divider` — and the text placement (`textPadding`, title/subtitle offsets and widths, `edgeSpread`) resets so the words are placed afresh. Every colour, the font family, text sizes, tracking, case, words, grid, icons and artboard stay the template's own. One undo entry. With nothing open the buttons still apply the full preset look.

## Padding per side (2026-11-24)

Owner: `src/lib/svgBuilder/padsides.ts` (`padOf`, `withPadSide`, `foldPad`, `parsePadSides`); `layout.ts` insets the icon area by each side's own value; `SvgBuilderEdgeHandles.tsx` grips; `SvgBuilderCustomize.tsx` boxes.

- The artboard keeps ONE `padding` until a single side is set; from then `artboard.padSides` holds `{top, right, bottom, left}` (each 0–160 px). Four equal sides fold back into `padding` with `padSides: null`, so presets, older templates and stored sheets without sides pad all four alike.
- **On the artboard:** a padding grip drags only its own side (badge `Pad left 26 px`); **holding Shift** at any moment of the drag sets all four to the dragged value (badge `Pad 26 px · all`). The side touching the banner has no grip. Each drag is one undo step.
- **Customize → Artboard:** **Pad** sets all four; **T / R / B / L** (`builder-pad-top` / `-right` / `-bottom` / `-left`) set one side each — the only way to the banner side.
- Saved with the look (templates, artboards, preset JSON) like every artboard value.

Tests: `tests/svg_builder_stage_nav.test.ts` (zoom math), `tests/svg_builder_workspace.test.tsx` (wheel/pan through Workbench), `tests/svg_builder_parity.test.ts` (layout-only preset), `tests/svg_builder_padsides.test.ts` + `tests/svg_builder_quickedit.test.tsx` (padding per side).

## Preview strip follows the filters (2026-12-15)

Owner: `stripArtboardsOf` / `stripArtboards` in `src/svgBuilder/artboardview.ts` (the same `matchesArtboard` rule as the Final artboards list).

- **Filter previews** (`builder-strip-filtered`, beside ◀ ▶; `prefs.stripFiltered`, on by default, remembered): while a Final artboards filter is set, the stage's left strip and the ↑ ↓ keys keep only the artboards of the stage's template that pass it. The **open artboard always stays** (also after an export makes it fail "Not exported"). `builder-strip-filtered-count` says "N of M" while it narrows.
- Off, or with no filter: every artboard of the template, as before. No match: no strip (the stage takes its room); the checkbox and "0 of M" stay.
- The pictures' icon texts are still loaded for every artboard of the template (`previewedArtboards`).

Test: `tests/svg_builder_strip_filter.test.tsx`.

## Artboard pictures: zoom and quick preview (2026-12-15)

- **PREVIEW** slider in the Final artboards head (`builder-artboard-zoom`, `-value`): the shared 48–800 px zoom (`ui/ZoomSliderBase`, `lib/zoom`), `prefs.artboardZoom` (default 56), CSS `--art-h` on `builder-artboards`. The stage strip keeps its own width.
- **Quick preview**: hovering an artboard thumbnail — in the list or in the stage strip — floats the whole artboard beside it (`builder-artboard-hover-<id>`). One owner, `ui/HoverPreview.tsx` (`useHoverPreview`, `hoverPreviewAt`), shared with the Stock Upload history thumbnails; `HOVER_LARGE` = `.stock-history-hover-preview.is-large` (≤ 760 × 560). It never takes the pointer, stays inside the window, and is skipped for a thumbnail already that tall.

Test: `tests/svg_builder_artboard_preview.test.tsx` (history: `stockupload_ui.test.tsx`).

## Supporting title → Apply to all selected (2026-12-15)

Owner: `src/svgBuilder/actions/subtitleall.ts`. The button `builder-subtitle-apply-all` sits in the SUPPORTING TITLE header (Customize → Banner) and shows "(N)" = the checked artboards in view (the list head's "N selecked", `subtitleScope`); disabled at 0.

- It writes the field's text (the stage's `banner.subtitle`, ≤ 140 characters) into `subtitle` of each of them — ONE undo step holding only the changed artboards (`replaceSides`). Unchecked or filtered-out artboards are not touched; main titles, icons and metadata stay.
- Every artboard remembers its words, so one whose sheet has **no banner** takes them too (shown once a banner is) — the toast counts those apart. Nothing to change: the toast says so, no undo step.

Test: `tests/svg_builder_subtitle_all.test.tsx`.

## Final artboards: pinned filters and head (2026-12-15)

The filter bar and the list head (check-all, count, PREVIEW zoom, bulk buttons) sit in one sticky bar, `builder-artboards-top` (`.bld-artboards-top`), which stays at the top while the list scrolls. It stops right under the builder's own pinned header: `pinnedoffset.ts` (`usePinnedHeaderHeight`, mounted by `SvgBuilderHeader`) writes the header's measured height to `--bld-header-h` on `builder-panel` and follows its resizes. Layer 6: over the rows, under the header (20) and the popups. Test: `tests/svg_builder_artboards_pinned.test.tsx`.

## Icon folder button (2026-11-30)

An icon's quick toolbar has **📂** (`builder-quick-icon-folder`) beside ✎: it shows that icon's SVG file in its folder in Explorer through the local helper and copies the path (`actions/location.ts` `openIconLocation`, the shared `ui/locate` reveal). Without the helper or the opened folder's full path, the path is copied and the toast says why.
