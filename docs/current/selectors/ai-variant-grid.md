# Variant tiles (AI sources, SVG versions) — UI selectors

Contract: [sor/ai-variant-grid](../sor/ai-variant-grid.md). Selector rules:
[shared](shared.md#i-selector-object-structure--for-every-element).

| Test id | Element | Notes |
|---|---|---|
| `variant-view-select` | select (`svg-bulk`, right of ZOOM) | "Variants": `grid` (default) / `chips`; global, per browser (`iconSplitter.ui.variantView.v1`) |
| `svg-ai-grid-{sourceId}` | grid (focusable) | inside `svg-ai-{sourceId}`, Grid view only, when the row has at least one done regeneration; ← → step the popover, Enter accepts, Escape closes |
| `svg-ai-chip-{sourceId}-orig` / `svg-ai-chip-{sourceId}-{n}` | tile buttons | same ids as the chips; the first tile is the variant in use, class `big` and `active`, `data-active="true"`; a click accepts that variant |
| `svg-ver-grid-{sourceId}` | grid (focusable) | the SVG versions, inside `svg-prev-frame-{sourceId}`, Grid view and two or more usable versions; the big tile (class `face`) holds the live `svg-prev-{sourceId}` |
| `svg-ver-chip-{sourceId}-{n}` | tile buttons; for the shown version its label | same ids as the chips; a click shows that version, never approves; the shown one `data-active="true"` |
| `svg-ver-popover-{sourceId}` | large preview | as below, for a small SVG tile; never opened by the big one |
| `svg-ai-popover-{sourceId}` | large preview | in `document.body`, `position: fixed`, shown while a tile is hovered or stepped to; label plus the key hint |
