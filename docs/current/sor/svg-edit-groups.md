# Edit mode: groups and layers, one tree (2027-01-01)

[Path editor](svg-path-editor.md) · [Layers panel](svg-edit-layers.md) · [objects](svg-edit-objects.md) · [Ctrl+G groups](svg-edit-fill.md#group-and-ungroup-2026-11-28)

The file's own sections (`<g id="dial">`) and the Ctrl+G groups are groups
alike: they open with Ungroup, move with the layer keys and are dragged in the
Layers panel. `PathModel.tree` says where every layer stands, bottom to top:
shape numbers and boxes (`LayerBox`, one per container of the file). Absent =
the file's own order. It is undoable like the rest of the model. What the
session made and nothing moved yet stands by its anchor (`above`, `like`).

## Contract

| Rule | Where (`src/lib/pathedit/`) |
|---|---|
| **Ungroup** (Ctrl+Shift+G) opens one level per press: the outermost group selected whole, else the group right round the picked part; its shapes stay selected, in place, in order | `ungroup.ts` `ungroupSession` |
| A group stays, and the bar says why: a clip, mask, filter, class, blend mode or CSS transform works on the whole of it, or the file draws a part of it again (`<use>`) | `ungroup.ts` `whyNotUngrouped`, `adopt.ts` `canOpen`, `copies.ts` |
| A shape or group that leaves a group looks as before: the group's transform, fill, stroke, opacity … are written onto its own tag when its new place would not give them | `adopt.ts` `adopted` |
| **Ctrl+] / Ctrl+[** (Shift: front / back): a file group or Ctrl+G group picked whole moves as one layer, and is passed as one; a part of it moves inside it and never leaves it | `layers.ts` `arrangeSession` |
| **Dragging**: shapes, file groups and Ctrl+G groups, several at once, above / below a row or on top inside a group. Dropped among a Ctrl+G group's layers = a member of it; taken out = no member. Not into itself; not a shape drawn again by `<use>` out of its group | `layermove.ts` `dropSession`, `canDrop`, `draggedRows` |
| A file group with nothing left in it — its layers moved out or [deleted](svg-edit-layers.md) — is gone; its `id` goes to its only shape when that has none, so the name stays | `layermove.ts` `taken`, `stack.ts` `givenId` |
| Finish and the artboard write along the tree with one writer; nothing moved = the same bytes. What the app lists nowhere (a title, a text) stays in its group | `treewrite.ts` `withTree`, `svg/pathedit/liveorder.ts` |

## Parts

`doctree.ts` the file's containers · `stack.ts` the tree of a session ·
`treewrite.ts` the file along a tree · `adopt.ts` what a layer takes along ·
`layerdrop.ts` where the pointer drops · `svg/pathedit/useLayerDrag.ts` the drag.

Checked on all 4,444 icons of the library: unchanged = the same text, and
12,000 random moves, drops and ungroups kept every shape's place, paint and pen;
3,411 drawings of 1,766 icons with groups, before and after, look the same in Chrome.

Tests: `pathedit_file_groups`, `svg_edit_layer_drag`, `pathedit_layer_order`,
`pathedit_layers_panel`, `pathedit_groups`.
