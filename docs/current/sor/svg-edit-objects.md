# Edit mode: objects — Split, Combine, cut / paste, groups (2026-11-29)

[Path editor](svg-path-editor.md) · [Layers panel](svg-edit-layers.md) · [autosave](svg-edit-autosave.md) · [fills, Expand, Divide](svg-edit-fill.md) · [handles, layer order](svg-path-editor-handles.md)

## What an object is

One drawn element of the file (`<path>`, `<rect>`, …) is ONE object, however
many lines or filled pieces its path data holds. Picking any of them selects
the object, so the points of all its lines are live. A **piece** is one line,
or one fill with its holes (`fill.ts` `pieceAnchors`).

What is **picked** (`split.ts` `pickedSubs`): every subpath of a selected
object none of whose points is selected; else the subpaths that have a selected
point (lines drawn in no object too).

## Contract

| Rule | Where |
|---|---|
| **Split** (button ⑂): each picked piece leaves its object and becomes an object of its own; an object picked whole falls apart into all its pieces (the first stays). The split-off objects stay selected, the rest of the old object is not. One piece only = nothing | `lib/pathedit/split.ts` `splitSession`, `partsToRelease`, `release` |
| **Combine** (button ⊕): everything picked becomes ONE object — the lowest-numbered picked shape takes the others' lines and fills and draws them its way. One object or nothing picked = nothing. Always one undo step (`session.ts` `record`: the path data does not change) | `split.ts` `combineSession` |
| **Ctrl+X**: the selected runs go to the clipboard and out of the drawing — every segment between two selected neighbours goes, a selected end point stays on what is left; a wholly selected line goes whole | `clipboard.ts` `cutPieces`, `keys.ts` `cutSelected` |
| **Ctrl+V**: the clipboard is put back exactly where it was copied (no nudge), as ONE new object, selected ALONE (the object it came from is not) and in no group. It is drawn like the object it came from; in another SVG like the first selected object | `clipboard.ts` `pastePieces`, `keys.ts` `pasteClipboard` |
| **Group** (Ctrl+G) takes anything picked: a piece picked inside a bigger object is split off first, a line drawn in no object becomes an object. **Ungroup** (Ctrl+Shift+G) dissolves the groups of the selected objects | `groups.ts` `groupSession`, `ungroupSession` |
| A pick of one group member (click on its fill or line, box) selects every member with all their points, so the group moves, scales and turns as one; double-click still picks a single piece | `groups.ts` `groupRefs`; `gesture.ts`, `strokepress.ts` |
| **Ctrl+] / Ctrl+[** (Shift: front / back) arrange EVERYTHING picked among its siblings: whole objects, objects the session made, and a line or piece picked inside a bigger object — that one is split off first and moves alone. Nothing to pass = nothing changes (no split) | `layers.ts` `arrangeSession`, `siblings`, `restacked` |
| A plain click on a line selects that line's object alone — other selected objects' points go; Shift adds; a press on what is already selected drags it | `strokepress.ts` `withOwner` |
| A press on one of SEVERAL selected objects — the middle of its fill, or its line — drags them all (one undo step); released without a move, it selects that object alone. Shift+press still takes it out | `pickdrag.ts` `pressAmong`, `afterRelease` |
| **Selecting is part of undo**: a change of the selection alone (click, Shift+click, box, Esc, Ctrl+A, double-click, a row of the Layers list) is a step of its own. Ctrl+Z takes back the selection made after the last edit before that edit; redo walks forward the same way; a new step drops what could be redone | `session.ts` `recordPick`, `undoSession`, `redoSession` (`EditSession.picks`, `.repicks`) |
| **Isolate mode** (key `0`, top row or numpad; button ◉): the selected objects are isolated — every other object of that moment is locked: dimmed on the artboard (25 %), dimmed in the Layers list, and no click, Shift+click, box, Ctrl+A, double-click or list row picks it (it is still snapped to). Every selected object is isolated at once (Shift+click, box, Ctrl+click in Layers). **Crossings are only between the isolated objects** (2026-11-30, `onFreeLines`; test `pathedit_isolate_cuts`): a locked object neither bounds an Alt+Shift line cut nor closes an area for an Alt+Shift fill cut or the Fill tool, and comes out unchanged; the tail cutter (Ctrl+J) still sees every object. `0` again leaves. Objects made inside the mode are free. The mode shows a light red background, `rgb(255 64 64 / 5%)`, on the surface and the artboard. Nothing selected = nothing happens | `lib/pathedit/isolate.ts` `toggleIsolate`, `pickModel`, `isLocked` (`EditSession.locked`); `useEditMode.ts` `useDimLocked`; CSS `.svg-edit-surface.isolating` |
| Each button says what it did, or why it did nothing | `useEditShapes.ts` `SAID`, handle `<id>-shapes-note` |

## Model and file

- A new object gets the next free number (`nextOwner`, from `PathModel.count`,
  the file's shape count) and an entry in `PathModel.adds` with `like` = the
  file shape it copies (`AddedFill.like`). Its subpaths keep their place in the
  model, so anchor selections stay valid. It keeps the colour, fill rule, "no
  line" and group the session set on the object it left.
- **Finish** writes it as a copy of that shape's element — a `<path>` with the
  same attributes (no `id`, no geometry attributes), its own `d` in that
  shape's units — right after the element, inside the same parent
  (`paintwrite.ts` `copiedTag`; data from `objects.ts` `addedData`).
- A shape left with no geometry (cut, combined away) is taken out of the file,
  element and closing tag (`paintwrite.ts` `goneEdits`).
- An added object stands on a file shape of its parent: `above` (drawn right after it) or `under` (right before the first one); `adds` is kept in drawing order. Arranging re-anchors it; file shapes trade slots (`PathModel.order`).
- The artboard shows the same live (`livepaint.ts` `copyOf`, `placeBy`).
- Groups: `PathModel.groups` holds object numbers; the file carries
  `data-edit-group="<n>"` on each member's element ([details](svg-edit-fill.md#group-and-ungroup-2026-11-28)).

## Limits

- A split-off or pasted object cannot be expanded or divided until the edit
  is saved; then it is an ordinary shape.
- Objects trade places only inside their parent element (a `<g>`); a Fill-tool
  shape is a child of the root `<svg>` and is arranged among the root's children.
- **Draw, a new line** (`drawgesture.ts` `lineObject`, `asObject`): it goes
  into the first selected object that draws a line; with none (nothing
  selected, or only fills) it becomes an object of its own at the first click,
  selected with the others and drawn like the file's first line shape (a file
  with no line shape: like its first shape, so a line may not show there).
- Pasting into another SVG with nothing selected draws the piece like that
  file's first line shape.

## Control colour

The edit mode's controls — anchors, handles, the selection box with its knobs,
the box-select and skew frames — are drawn in ONE colour: Edit setting
`controlColor` (`#rrggbb`, default `#1a8cff`, validated on read). It is picked in
the top bar (**Controls**, `<id>-control-color`; ↺ `<id>-control-color-reset`
puts the blue back) or in ⚙ Edit settings (`svg-edit-control-color`). The
preview frame carries it as the CSS variable `--ov-c`, which every control
style reads (`overlaymarks.ts` `BLUE`, `wash`) — a new colour needs no redraw.
Snap marks and cut hints stay red; the Ctrl-hover dots in the list stay blue.
Test: `pathedit_control_color.test.tsx`.

## Handles and tests

`<id>-split`, `<id>-combine`, `<id>-group`, `<id>-ungroup`, `<id>-shapes-note`, `<id>-isolate`.
Tests: `pathedit_split_combine.test.ts`, `pathedit_split_ui.test.tsx`,
`pathedit_groups.test.ts`, `pathedit_copy_drag.test.ts`, `pathedit_layer_order.test.ts`,
`pathedit_select_undo.test.ts`, `pathedit_isolate.test.tsx`, `pathedit_draw_empty.test.tsx`.

## Alt + drag copies (2026-11-30)

`lib/pathedit/altcopy.ts`, test `pathedit_alt_drag_copy`. In the Select tool, an
Alt press on a shape (its painted area, its drawn line, or a line of the
selection) arms a copy, as in Figma. Once the pointer moves past the drag
distance, the shapes are copied in place, each as its own new object written
as a copy of the original's element (same look), and the COPIES move; the
originals stay. A selected shape copies the whole selection, an unselected one
itself with its group. The copies become the selection; copy + move are one
undo step. A release without that move does what Alt did before (Alt + click
on a line of the selection removes that segment, now on release). Alt on an
anchor or handle, Alt + Shift and Alt + drag on empty space are unchanged.


**Rounded `<rect>`** (2026-11-30, `svgdoc.ts` `rectD`, test `pathedit_shapes`): `rx` / `ry` load as a quarter-ellipse curve per corner (one given stands for both, each at most half its side, as SVG reads them), so moving or editing it keeps the rounded corners. Before, it loaded as four square corners and the first edit wrote them.
