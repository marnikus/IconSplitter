# Edit mode: Layers panel (2026-11-29)

[Path editor](svg-path-editor.md) · [objects: Split, Combine](svg-edit-objects.md) · [groups and layers](svg-edit-groups.md)

A column on the right of the edit artboard, flush with the window's edge, that lists every object of the
session with a small preview, inside the file's groups and the edit groups,
topmost first — as Illustrator and Figma do.

## Contract

| Rule | Where |
|---|---|
| One row per object (a drawn file shape, or an object the session made), named by its `id`, else by its kind (`<Path>`, `<Rect>`, …). An object with no geometry left is not listed | `lib/pathedit/layertree.ts` `layerTree`, `shapeNames` |
| The file's container elements (`<g>`, any element holding shapes) are **layer** rows, named by `id`, else `<Group>`; their children are indented under them. An empty container is not listed | `doctree.ts`, `layertree.ts` `layerTree` |
| Rows are topmost first and follow the session's tree ([groups and layers](svg-edit-groups.md)), live | `layertree.ts` (from `stack.ts` `stackOf`) |
| An object the session made stands where Finish writes it: a split-off / pasted one in its shape's container, above the shape it stands on (or under the first); a Fill-tool shape under the root, above the container holding the shape it sits on | `stack.ts` `stackOf` |
| An **edit group** whose members all stand in one list — shapes, and sections that are in it whole — is a folder row "Group n" at its topmost member's place; members spread over parts of sections stay where they are and carry a `Gn` badge | `layertree.ts` `withFolders` |
| A click on a row selects that object alone (no points picked); Ctrl / Shift+click adds it, or removes it when selected; a shape picked with all its points counts as a whole layer then. A click on a layer or group row does the same with everything inside it | `layertree.ts` `selectOwners`, `ownersUnder` |
| What is selected on the artboard is marked in the list (`aria-selected`); a container is marked when everything in it is selected | `svg/pathedit/EditLayersPanel.tsx` |
| **Dragging a row** moves it — with all that is selected when it is one of them: a press that moves 4 px, a line where it lands, a group's row framed when it goes inside, the name at the pointer (faded where it cannot go), one undo step; Esc puts it down. Under the last layer of a group the pointer's side chooses how far out it goes; near the list's ends it scrolls; a locked row (isolate) is not dragged | `layerdrop.ts` `dropAt`, `svg/pathedit/useLayerDrag.ts` |
| **Delete** (or Backspace) takes the marked rows out whole — a shape, a section, a Ctrl+G group — in one undo step; so does **🗑** in the panel's head, off while nothing is marked. With points picked the key means [those points](svg-path-editor.md), 🗑 still the whole rows. A held key never runs on from a point to its shape; a locked layer (isolate) stays. Finish writes the file without them and without a `<g>` that held nothing else | `lib/pathedit/remove.ts` `removeObjects`, `keys.ts` `removeSelected`, `treewrite.ts` `boxText` |
| The preview is the object's outline in a box fitted to it, with its own fill and line (the session's colour when set); it is not redrawn while a drag is under way — it catches up on release | `layertree.ts` `objectThumb`; `EditLayersPanel.tsx` `useThumbs` |
| The top bar's "☰ Layers" button (right after the tail cutter's Apply) hides / shows the panel; remembered on this device (`EditSettings.layers`, shown by default, validated on read); the artboard is fitted beside it | `SvgPathEditor.tsx` `LayersToggle`, `svg/editsettings.ts` |

Everything the top bar and the keys do acts on the selection made in the list
(Group, Split, Combine, Ctrl+] / [, Fill selected, …).

## Limits

- A group folder is drawn at its topmost member's place: a non-member lying
  between two members is listed under the folder.
- Rows cannot be renamed, hidden or locked; containers cannot be collapsed.

## Handles and tests

`<id>-layers` (panel), `<id>-layers-delete`, `<id>-layers-toggle`, rows `<id>-layer-o<object>`,
`<id>-layer-g<n>` (file container, document order), `<id>-layer-eg<n>` (edit
group); while dragging `<id>-layers-line`, `<id>-layers-drag`. Tests:
`pathedit_layers_panel.test.tsx`, `svg_edit_layer_drag.test.tsx`, `pathedit_delete_layers.test.tsx`.
