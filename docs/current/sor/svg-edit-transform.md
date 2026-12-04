# Edit mode: transform mode (Ctrl+E / E)

[Path editor](svg-path-editor.md) · [objects](svg-edit-objects.md) · [undo](svg-edit-undo.md)

Owner: `src/lib/pathedit/transform.ts` (mode, anchor point, even scale),
`boxdrag.ts` (presses and drags), `boxtarget.ts` (what a press hits),
`src/svg/pathedit/overlaymarks.ts` (the drawn anchor point),
`TransformButton.tsx`, `hotkeys.ts` / `useModeKeys.ts` (keys). Tests:
`tests/pathedit_transform.test.ts`, `tests/pathedit_transform_ui.test.tsx`.

Added 2026-12-04 (user): transform the active object, or the group / all the
selected objects, around an anchor point the user can move.

## Turning it on and off

- **On:** **Ctrl+E**, **E** (Illustrator's Free Transform key) or the ⤧ button
  (`<id>-transform`, pressed while on). Ctrl+T also asks for it, but Chrome
  keeps Ctrl+T for a new tab and never passes it to a page; Ctrl+E is taken
  from the browser (its default is prevented). 2026-12-04 (user: "Ctrl+E or T
  is overridden by the browser").
- **Any keyboard layout** (`layoutKey`, hotkeys.ts): on a non-Latin layout a
  letter key counts by its physical key (Russian "у" = E, "я" with Ctrl = Ctrl+Z),
  for every edit-mode shortcut; Latin layouts keep their own letters.
- It takes the selected objects WHOLE: every point of them (and of picked lines
  of no object) is selected, the tool becomes Select, and the box is drawn solid.
  Nothing selected: nothing happens (the button is disabled).
- **Off:** Ctrl+E / E / ⤧ again, **Esc** or **Enter**. The selection stays;
  Enter does not leave the edit mode while transform mode is on.
- Each press says what happened (`<id>-shapes-note`): on with its hints,
  "Transform ended", or "Nothing to transform" with nothing picked.
- **Undo / redo** clear the picked points; in transform mode the objects are
  taken whole again, so the box and anchor point stay (`retakeTransform`).
- A mode whose box is gone (nothing picked, another tool) counts as off: the
  next Ctrl+E / E turns it on at once.
- Known limit: with the anchor point right next to the handle being
  Shift-dragged, a small move scales a lot (the factor is measured from it).

## The anchor point

- Drawn as a blue ring with a cross on a white disc (`[data-transform-pivot]`,
  visible on any artwork), at the box centre at first. The dashed box is the
  plain selection; transform mode draws it solid with the anchor point.
- **Drag** it anywhere (cursor: move). It snaps to the box's corners, edge
  middles and centre within 8 screen px. Moving it does not change the
  drawing and is no undo step.
- It is kept RELATIVE to the box (`TransformMode.u`, `.v`), so it follows the
  objects when they move or scale. Other objects selected since Ctrl+T: their
  box centre.

## Transforming

- **Rotate** (the knob or outside a corner) turns around the anchor point; the
  point stays where it is. Shift: 15° steps.
- **Shift + a scale handle** scales evenly in every direction about the anchor
  point: one factor for both axes, from how far the pointer moved from the
  point compared with where it was pressed (a corner along both axes, an edge
  along its own). Never below 1 %.
- **A handle without Shift** scales as outside the mode: the opposite side stays.
- **Skew** (an edge dragged along itself) as outside the mode.
- **A press inside the box** moves the whole selection (single points are not
  picked while the mode is on).
- Every transform is ONE undo step ([undo](svg-edit-undo.md)).
