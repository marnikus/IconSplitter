# Variant tiles: AI sources and SVG versions

Owner: `src/lib/variantgrid.ts` (geometry, pure), `src/svg/VariantTiles.tsx`
(tiles, hover popover, keys — both kinds), `src/svg/VariantGrid.tsx` +
`aivariants.ts` (AI-source images), `src/svg/SvgSide.tsx` (SVG versions),
`src/ui/variantview.ts` + `src/ui/VariantViewSelect.tsx` (the switch).
Tests: `tests/variant_grid_layout.test.ts`, `tests/variant_grid_popover.test.tsx`,
`tests/svg_imgreg_ui.test.tsx` ("the AI-source variant grid"),
`tests/svg_version_grid.test.tsx`. Selectors: [ai-variant-grid](../selectors/ai-variant-grid.md).

Added 2026-12-03 (user): pick an AI-source variant seeing every variant at
once, instead of one big preview with `original` / `v1` … chips under it.

## SVG versions (2026-12-24, user)

"Select versions for SVG same as it works for AI sources, with previews and
quick selecting, but still let user click and edit the icon as before." A row
with two or more usable versions (generated and valid) shows them as the same
tiles, in the SVG preview's own box. What differs from the AI side:

- **The big tile stays the live preview** of the shown version, not a button:
  double-click (or ✎ Edit) opens the edit mode, Ctrl + hover, Ctrl + scroll and
  the tail highlights work, and no popover covers it. Its label is the button
  that pins a version shown only by default. Opening the editor takes the focus
  off the tiles, so their arrow keys stay out of it.
- **A small tile** is that version's document, sanitized and drawn with the
  preview stroke like the big one. A click [chooses it](version-acceptance.md#svg)
  through `preferVersion`: it never approves the row.
- **Background:** the tiles and the popover carry the chosen preview colour.
- One usable version, or Chips, keeps the framed preview with chips under it.

## Where it applies

Every list row whose AI source has variants to choose between. Today that is
the Generate SVG tab (`imageVersions` with status `done`); no other tab keeps
AI-source variants. With no done regeneration the row shows the single
preview as before.

## The switch

The **Variants** drop list in the Generate SVG pinned toolbar (right of the
ZOOM slider; first put in the top bar, moved the same day at the user's
request) is one global, per-browser choice, key `iconSplitter.ui.variantView.v1`:

- **Grid** (default): the variant grid below. The AI-source strip keeps its
  in-flight bar and last failure, but not the chips.
- **Chips**: the earlier single preview with the version chips in the strip.

Anything but `"chips"` stored reads as Grid.

## Layout

The grid fills the AI-source preview's own box, so the row's columns and zoom
do not change.

- **Variants:** the original plus every done regeneration, between 2 and 21.
- **Selected tile:** the variant in use (the main source) is a 2 × 2 tile at
  the top-left.
- **Other tiles:** 1 × 1 tiles in their own order, filling the cells around
  the big tile row by row.
- **Grid size:** columns × rows (each at least 2, up to 12) are chosen so the
  square cell is largest in the box. Tiles therefore follow the box's shape
  and never grow as the count grows.
- **Labels:** each tile carries its label in the top-right corner
  (`original`, `v1` …), clear of the slot's `AI source` tag. On a small tile
  under 48 px it shows on hover only, so it never hides the picture.
- **Images:** shown with `object-fit: contain`.
- **Box size:** the big tile's image reports its pixel size, which sets the
  box the same way the single preview did.

## Hover, keys and picking

- **Hover popover:** hovering a tile opens a large preview about the size of
  the area, beside the panel: on the right when it fits, else on the left,
  kept inside the viewport, with no connecting line (removed 2026-12-03, user).
  The popover renders in `document.body` with `position: fixed`, so no row
  clips it and the grid stays visible.
- **One at a time, closes by itself:** only one popover is open across all
  rows; hovering another grid closes the first. Any scroll (the window or a
  list, caught in capture) and any pointer move outside the grid close it,
  because a list scrolled under a still pointer sends no mouseleave.
- **Keys:** while a tile is hovered (focus not needed) or the grid is focused,
  ← → step the popover through the variants and wrap at the ends. A window
  listener catches them; keys typed into an input, textarea, select or
  editable element are left alone. Stepping never accepts. Enter accepts the
  variant shown, and Escape closes the popover. The keys are stopped at the
  grid, so the list's own keys do not run.
- **Double-click:** only its first click counts: the tiles change places on a
  pick, so the second one would land on another tile.
- **Click:** a click accepts that tile's variant through the same `onMain`
  owner as the chips, meaning the same pair-file write, toast and Undo. It
  [accepts the AI source](version-acceptance.md) without approving an SVG.
  Clicking the variant already in use goes through the same path.

## Known limits

happy-dom has no layout, so the popover's placement rule is tested in
`lib/variantgrid` only (seen right in Chrome, 2026-12-24). The preview corner (🗑, Paste) stays at the
bottom-right above the grid and can cover part of the last small tile.
