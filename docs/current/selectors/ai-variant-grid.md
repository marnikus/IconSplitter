# AI-source variant grid — UI selectors

Contract: [sor/ai-variant-grid](../sor/ai-variant-grid.md). Selector rules:
[shared](shared.md#i-selector-object-structure--for-every-element).

| Test id | Element | Notes |
|---|---|---|
| `variant-view-select` | select (`svg-bulk`, right of ZOOM) | "Variants": `grid` (default) / `chips`; global, per browser (`iconSplitter.ui.variantView.v1`) |
| `svg-ai-grid-{sourceId}` | grid (focusable) | inside `svg-ai-{sourceId}`, Grid view only, when the row has at least one done regeneration; ← → step the popover, Enter accepts, Escape closes |
| `svg-ai-chip-{sourceId}-orig` / `svg-ai-chip-{sourceId}-{n}` | tile buttons | same ids as the chips; the first tile is the variant in use, class `big` and `active`, `data-active="true"`; a click accepts that variant |
| `svg-ai-popover-{sourceId}` | large preview | in `document.body`, `position: fixed`, shown while a tile is hovered or stepped to; label plus the key hint |
