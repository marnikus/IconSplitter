# Edit mode: Fill tool, colours and swatches (2026-11-27)

[Path editor](svg-path-editor.md) · [handles, layer order](svg-path-editor-handles.md) · [Alt+Shift cuts](svg-edit-cuts.md) · [objects: Split, Combine, cut / paste](svg-edit-objects.md)

## Contract

| Rule | Where |
|---|---|
| Fill tool (`K`, 🪣): a click fills the closed area under it with the current colour — an area closed by several lines / fills, a piece of a fill cut off by a line, a hole in a fill, a closed line | `lib/pathedit/bucket.ts` `fillAt`, `planarface.ts` `cellAt` |
| A whole shape is recoloured in place (also a lone closed line, and a shape the tool added); any other area becomes a NEW filled shape of exactly that area, areas inside it left out as holes | `bucket.ts` `isWholeShape`, `loneLine`, `addCell` |
| A new shape sits just above what paints there, under everything when nothing does — lines stay on top; it is a root child `<path fill stroke="none">` in root units | `model.ts` `AddedFill`, `paintwrite.ts` `withPaint` |
| Fills live in the session's model (`PathModel.paint`, `.adds`): one undo step each, kept across point edits (`keepOrder`), part of "dirty" (`paintKey`) | `session.ts`, `objects.ts` |
| Finish writes: `fill` on a recoloured tag (its `style` too when a style / class could overrule), added shapes inserted; nothing else changes | `paintwrite.ts` |
| The artboard shows it live, in the saved order; undo puts a shape's own colour back | `svg/pathedit/livepaint.ts` |
| `Alt+click` (Fill tool) picks the colour under the pointer into the current colour; `Alt+Shift+click` also saves it as a swatch | `useEditFill.ts` `colorUnder` |
| Top bar: current colour over the second, swap (`X`), hex, six close colours (the SAME component as SVG builder's quick colour menu), saved swatches (`+` saves, right-click / Alt+click removes), ⌖ screen picker where the browser has `EyeDropper`, "Fill selected" | `EditColorBar.tsx`, `ui/SmartSwatches.tsx` |
| **Ctrl + right-click** (2026-11-30): fills the closed area under the pointer with the current colour with ANY tool — the same fill as a Fill-tool click (one undo step, the tool stays, isolate rules apply); the browser menu is suppressed while Ctrl is held | `useEditFill.ts` `isQuickFill`, `useEditorInput.ts`; test `svg_edit_ctrl_right_fill` |
| **Follows the selection** (2026-11-30): selecting objects makes the colour of the one picked last the current colour — its fill, or a line-only shape's line colour, the session's own first; nothing selected or not a plain colour (none, gradient): it stays. Only the colour changes, no shape | `useSelectedColor.ts`, `recolour.ts` `objectColor`; test `svg_edit_selected_color` |
| **Eyedropper** (2026-11-30, **I**, `…-tool-eyedrop`, a pipette cursor whose tip picks — the box's resize cursor never covers it; the stroke view moved to Shift+I): a click on a shape takes the colour drawn there (the session's own first) as the current colour and puts it on the selected shapes — a filled one's fill, a line-only one's stroke — one undo step per click; the selection stays, and the Select tool comes back. Nothing selected: only the current colour changes | `useEditFill.ts` `eyedrop`; test `svg_edit_eyedrop` |
| **Live colour** (2026-11-30): with shapes selected, every colour change in the bar (saved or close swatch, picker, hex, swap, ⌖) goes on them at once — a shape that fills gets its fill, a line-only shape its stroke colour (`model.strokes`, written as `stroke=`). Changes in a row (dragging in the picker) are one undo step; any other edit in between starts a new one. "Fill selected" still makes closed lines fill | `lib/pathedit/recolour.ts`, `useEditFill.ts` `paintSelected`; test `svg_edit_live_color` |
| Colours and swatches are remembered on this device, validated on read (max 32) | `editcolors.ts`, `lib/pathedit/palette.ts` |

## Expand stroke and Divide (2026-11-27)

Both work on the selected shapes, are one undo step, show live and are written by Finish.

| Rule | Where |
|---|---|
| Expand stroke (`Ctrl+Shift+E`, ◎): each line becomes a filled outline of its pen — the FILE's width, caps (butt / round / square), joins (round, miter within its limit, else bevel); curves stay curves (cut where they turn over 30°) | `lib/pathedit/strokering.ts`, `outline.ts` |
| A shape with no fill is rewritten in place (`fill` = the line's colour, `stroke="none"`, `fill-rule="nonzero"`); a shape that also fills keeps it and gets the outline as a new shape above | `outline.ts` `expandOne`, `PathModel.nostroke`, `.rules` |
| A closed line gives two rings wound opposite ways (the middle stays empty); a tight inner corner may loop over itself — the nonzero rule still paints exactly the pen | `strokering.ts` |
| Divide (`Ctrl+Shift+D`, ◩): selected fills that overlap are cut along each other into pieces, none overlapping, each with the colour that showed there; the largest piece of a colour replaces the old shape, the others are new shapes above it; no overlap = no change | `divide.ts`, `planarface.ts` `cellsOf` |
| Colours come from what the browser draws, else the file's attributes | `useEditShapes.ts` `drawnLooks`, `looks.ts` |

Handles: `<id>-expand`, `<id>-divide`. Tests: `pathedit_expand_divide.test.ts`.

## Limits

- Shapes the tool adds are compared against the drawing WITHOUT them (their
  edges repeat existing ones); after a save they are ordinary shapes.
- A new shape is arranged (Ctrl+] / [) among the root's children only ([objects](svg-edit-objects.md)).
- Expand uses the file's own line width, not a preview stroke preset.
- Only fills are set; a line's colour is not changed by the tool.

## Handles and tests

`<id>-tool-fill`, `<id>-color`, `-color-fg`, `-color-bg`, `-color-swap`,
`-color-hex`, `-color-swatch-RRGGBB`, `-color-custom`, `-color-saved-RRGGBB`,
`-color-save`, `-color-screen`, `-color-fill-selected`; transform mode:
`<id>-transform`, `[data-transform-pivot]` ([transform](svg-edit-transform.md)).
Tests: `pathedit_fill_bucket.test.ts`, `svg_edit_fill_ui.test.tsx`,
`pathedit_fill_closed_holes.test.ts` (holes closed only by several overlapping
fills, fills + lines, a curve, thick strokes; 2026-12-03).

## Group and Ungroup (2026-11-28)

Owners: `src/lib/pathedit/groups.ts`, `ungroup.ts`. Buttons `<id>-group`, `<id>-ungroup`; keys Ctrl+G, Ctrl+Shift+G.

- **Group:** the selected shapes, with the groups they are already in, become one group (two shapes at least). Groups are flat: there are no groups inside groups. A line or piece picked inside a bigger shape is split off first (2026-11-29, [objects](svg-edit-objects.md)).
- **Ungroup:** the groups round the selected shapes open, one level per press; the shapes stay selected ([groups and layers](svg-edit-groups.md)).
- **Selecting:** a click on a member (its fill or its line) selects the whole group with all its points, so it moves as one, Shift+click adds or removes it whole, a box that touches one member takes them all (`matesOf`, `withMates` in `gesture.ts`).
- **Model:** `PathModel.groups`, always tidy (members sorted, groups sorted). It is one of `MODEL_EXTRAS`, so edits keep it and Undo restores it.
- **File:** Finish writes the mark `data-edit-group="<n>"` on each member's own element (`withGroupMarks`; shapes added in the session get it in `paintwrite.ts`). Elements do not move and no `<g>` is written, so the drawing and the layer order never change. `fileGroups` reads the marks back when the file is opened; a lone marked shape is no group.
- The file's own `<g>` elements open, move and are dragged like these groups, but a click on the artboard picks one shape of them; the section's row in the Layers panel picks it whole.

Tests: `tests/pathedit_groups.test.ts`, `tests/pathedit_split_combine.test.ts`.
