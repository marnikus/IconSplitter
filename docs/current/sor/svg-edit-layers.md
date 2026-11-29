# Edit mode: Layers panel (2026-11-29)

[Path editor](svg-path-editor.md) · [objects: Split, Combine, groups, order](svg-edit-objects.md)

A column on the right of the edit artboard, flush with the window's edge, that lists every object of the
session with a small preview, inside the file's groups and the edit groups,
topmost first — as Illustrator and Figma do.

## Contract

| Rule | Where |
|---|---|
| One row per object (a drawn file shape, or an object the session made), named by its `id`, else by its kind (`<Path>`, `<Rect>`, …). An object with no geometry left is not listed | `lib/pathedit/layertree.ts` `layerTree`, `shapeNames` |
| The file's container elements (`<g>`, any element holding shapes) are **layer** rows, named by `id`, else `<Group>`; their children are indented under them. An empty container is not listed | `layertree.ts` `docTree`, `nodesOf` |
| Rows are topmost first and follow the session's layer order (Ctrl+] / [), live | `layertree.ts` (order from `layers.ts` `drawOrder`) |
| An object the session made stands where Finish writes it: a split-off / pasted one in its shape's container, above the shape it stands on (or under the first); a Fill-tool shape under the root, above the container holding the shape it sits on | `layertree.ts` `placeOf` (`layers.ts` `fileAnchor`) |
| An **edit group** whose members are all children of one container is a folder row "Group n" at its topmost member's place; members spread over containers stay where they are and carry a `Gn` badge | `layertree.ts` `withFolders` |
| A click on a row selects that object alone (no points picked); Ctrl / Shift+click adds it, or removes it when selected. A click on a layer or group row does the same with everything inside it | `layertree.ts` `selectOwners`, `ownersUnder` |
| What is selected on the artboard is marked in the list (`aria-selected`); a container is marked when everything in it is selected | `svg/pathedit/EditLayersPanel.tsx` |
| The preview is the object's outline in a box fitted to it, with its own fill and line (the session's colour when set); it is not redrawn while a drag is under way — it catches up on release | `layertree.ts` `objectThumb`; `EditLayersPanel.tsx` `useThumbs` |
| The top bar's "☰ Layers" button (right after the tail cutter's Apply) hides / shows the panel; remembered on this device (`EditSettings.layers`, shown by default, validated on read); the artboard is fitted beside it | `SvgPathEditor.tsx` `LayersToggle`, `svg/editsettings.ts` |

Everything the top bar and the keys do acts on the selection made in the list
(Group, Split, Combine, Ctrl+] / [, Fill selected, …).

## Limits

- A group folder is drawn at its topmost member's place: a non-member lying
  between two members is listed under the folder.
- Rows cannot be dragged to reorder, renamed, hidden or locked; containers
  cannot be collapsed.

## Handles and tests

`<id>-layers` (panel), `<id>-layers-toggle`, rows `<id>-layer-o<object>`,
`<id>-layer-g<n>` (file container, document order), `<id>-layer-eg<n>` (edit
group). Tests: `pathedit_layers_panel.test.tsx`.
