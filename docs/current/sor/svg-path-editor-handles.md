# Path editor — handles and tests (2026-11-06)

Back to [the path editor](svg-path-editor.md).

## Handles

`svg-edit-btn-<id>`, `svg-edit-modal`, `svg-edit-<id>` (artboard, `data-stroke`
thin / preset), `-editor`, `-toolbar`, `-tool-select`, `-tool-draw`, `-stroke`,
`-position`, `-prev`, `-next`, `-legend`, `-finish`, `-cancel`, `-pick`,
`-leave`, `-leave-save`, `-leave-discard`, `-leave-stay`; `svg-edit-settings`,
`svg-edit-settings-dialog`, `svg-edit-anchor-px`, `svg-edit-pick-px`; `svg-edit-bg-<preset>`, `svg-edit-bg-custom`.

## Alt + click on a line (2026-11-09)

Select tool, on a line of a selected shape (not on a point: Alt on a point
still deselects it): `ops.removeSegment` removes just that segment. Both
anchors stay, every other segment keeps its exact shape; an open line splits
in two, a closed shape opens there, the handles of the removed segment go, a
lone point left behind goes. One session undo step; the anchor picks are
dropped. Legend: "Alt+Click line". Test: `pathedit_remove_segment.test.ts`.

**Alt + Shift + click** on a line removes the part between the two crossings
around the click, even with no anchors there (`stretch.ts`): a crossing is where
another line (or a far part of the same one) cuts it or ends on it. Anchors are
made on both crossings (the shape is kept), the part between goes: an open line
splits, a closed shape opens, an anchor inside goes too. A **tail** — an open
line bounded by ONE crossing — is now removable the same way: the mark runs from
that crossing to the line's end and the click drops it, leaving the end on the
other line; a line with no crossing is never touched. While both keys are held
over a line the part is drawn red (`cutHint`, overlay `data-cut-hint`, never
written; it follows the next pointer move). One undo step. Tests:
`pathedit_cut_between.test.ts`, `pathedit_cut_tail.test.ts`,
`pathedit_cut_between_ui.test.tsx`. Rules together: [edit-mode cuts](svg-edit-cuts.md).

## Alt + Shift over a filled area (2026-11-20)

On empty space over a **closed, filled** area, both keys mark that area's own
outline red (`cutRegionHint`, overlay `data-cut-region`); the click **cuts it
out**, so the paint inside it goes (`lib/pathedit/region.ts` `cutRegion`). Only
filled rings paint: a `fill="none"` outline — a stroked circle inside a filled
pin — is a CUTTER, and the click adds its ring to the filled path behind it, so
the pin gets the hole and the stroke keeps its look. Under `nonzero` a ring
nested in one other filling ring is walked the other way instead; under
`evenodd` one added ring flips the parity. The artboard repaints from the model,
so the hole shows at once. The innermost closed ring wins; a point that is
already a hole gets no mark. One undo step, selection kept clear. Legend: "Alt+Shift+Click fill". Tests:
`pathedit_region_cut.test.ts`, `pathedit_region_cut_ui.test.tsx`.

## Beyond the artboard's border (2026-11-10)

A 72 px **pasteboard** ring (a spread shadow on `.svg-edit-board`, under the art)
surrounds the artboard and the frame clips only at its outer edge. The picture
does not clip (`svg{overflow:visible}` in the shadow root), so **lines, anchors
and handles** beyond the border are drawn there, and they **react like anywhere
else**: a transparent layer behind the art (`<testid>-pasteboard`,
`.svg-edit-pasteboard`) takes the same pointer handlers as the art
(`useEditorInput` `margin`) — press, drag, pick, hover cursor, and the wheel
zoom / middle-drag pan (they bubble to the board). The bar, arrows, AI panel and
legend are lifted above that layer (`z-index: 2`) because it reaches under them.
Test: `pathedit_outside_board.test.tsx`.

## Select all and whole lines (2026-11-10)

**Ctrl + A** selects every object on the artboard and all their anchors
(`keys.selectAll`; the browser's select-all never runs; not an edit, no undo
step). **Double-click** a line (or one of its points) selects that whole line;
**Shift + double-click** adds it to the selection, **Alt + double-click**
excludes it (`linegesture.doubleClick`). **Shift + click toggles whole objects**
(2026-11-30, after a box too): on a selected object's fill or line it leaves
with all its points (`pickdrag.withoutObject`, on release — Shift + drag still
moves and snaps); on another object it joins. Test `pathedit_shift_toggle`. Alt + click removes a segment, so an Alt + double-click first takes back
a removal its own first click made (`EditorState.lineCut`, within 0.8 s; no undo
step is left). Tests: `pathedit_select_lines.test.ts`, `pathedit_select_lines_ui.test.tsx`.

## Skew by angle from a box edge (2026-11-09)

With two or more points selected, a drag **along a box edge** (between the corner
squares) skews them like Photoshop (`skew.ts`): about the box **centre**, the
dragged edge follows the pointer and the opposite edge goes the other way;
tan(angle) = travel ÷ the edge's distance from the centre, so it is an angle
(a shear: lengths along the sheared axis stay). Top / bottom edges shear x,
left / right edges shear y. **Shift** snaps to 15°; never past 85°. Cursor: a
double arrow parallel to the edge. While dragging, the overlay shows the skewed
box (`data-skew-quad`), the centre crosshair (`data-skew-pivot`) and
"⊿ : -11.6°" beside the pointer (`data-skew-readout`); `EditorState.skewHint`,
never written. One undo step. Test: `pathedit_skew.test.ts`.

## Tests

`pathedit_core.test.ts` (model, ops, hit/snap, gestures, file), `pathedit_objects.test.ts`, `pathedit_live_shapes.test.tsx` (moved circle drawn live, no guide in preset), `pathedit_nudge.test.tsx` (arrow keys), `pathedit_copy_drag.test.ts` (copy / paste, drag by a selected line), `pathedit_scale.test.ts` (box, free / proportional / edge scale), `pathedit_line_ops.test.ts` (double-click, Ctrl+click, Delete / Ctrl+Delete), `pathedit_select_mods.test.ts` (Shift adds, Alt removes), `pathedit_shapes.test.ts` (shapes as objects, thin-line picking, shape → path write), `pathedit_pick_tolerance.test.tsx` (tolerance rule + setting), `pathedit_stroke_lines.test.ts` (root `<svg>` paint, a stroke line its own object, half-pen tolerance)
(objects: select, Shift, Esc, marquee, joint moves, snap to unselected, per-object write), `pathedit_bg.test.tsx` (artboard background), `pathedit_modal.test.tsx` (full-screen mode: layout, keys, rows, Save/Discard, 50-step history), `pathedit_ui.test.tsx`
(session in the page, Finish + undo/redo, Edit settings, wiring), `svg_editor_perf.test.tsx` (real-time structural sharing via `mapSelectedAnchors`, cached `svgdoc.cachedPathTags`, lazy `writeObjects` only on Finish/cut, incremental `changedPreviewData` per-dirty-owner `d` writes, and pooled `<circle>` / scale-box layers in `editoroverlay.ts`).

<a id="edit-settings"></a>

## Edit settings

`svg/EditSettingsButton.tsx`, `svg/editsettings.ts` (`iconSplitter.svg.editSettings.v1`):
anchor point size 4–24 px (default 10), used by the editor and the Ctrl-hover
dots (`anchoroverlay.ts`); **click tolerance to select a shape** 2–40 px
(default 14): how far from a (thin) shape's line a single click still picks it.

<a id="rotate"></a>

## Rotate (2026-11-06)

With 2+ points selected the scale box has a rotate handle: a circle on a 24 px
stem above the top edge. Dragging it turns the selected points and their curve
handles around the box's centre (`scale.rotateAnchors`, `rotateAngle`); Shift
snaps to 15° steps; one drag = one undo step. **Corner zones**: just outside a
corner, past its scale handle (≤ 20 px), the cursor turns into a rotate cursor
and a drag rotates the same way; scale handles show resize cursors
(`boxtarget.boxTargetAt` / `boxCursorAt`, shared by press and hover). Handles: `[data-rotate-handle]`,
`[data-rotate-stem]` in the overlay. Tests: `pathedit_rotate.test.ts`, `pathedit_rotate_zones.test.tsx`.

## Overlay under the board zoom

The board zooms by a CSS transform on the preview frame, which `non-scaling-stroke`
does not undo. The frame sets `--ov-z` (the zoom) and every overlay line width and
dash, plus the thin view outline, is `calc(… / var(--ov-z))` (`overlaymarks.overlayCss`,
2026-11-26), so marks stay screen-sized at any zoom. Test: `pathedit_overlay_zoom.test.ts`.

## Layer order (2026-11-27)

Ctrl+] / Ctrl+[ move the selected shapes one layer forward / back; with Shift,
to the front / back (read by physical key, any layout). A shape trades slots only
with sibling shapes; groups stay put. `PathModel.order` holds it (undoable, kept
across edits by `keepOrder`); the artboard follows (`liveorder.ts`), clicks pick
the top shape (`drawRank`), Finish writes the slots (`layers.ts` `withOrder`).
Tests: `pathedit_layer_order.test.ts`.
