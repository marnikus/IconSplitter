# SVG edit mode — Save changes after edit (autosave)

[Path editor](svg-path-editor.md) · [objects](svg-edit-objects.md) · [Layers panel](svg-edit-layers.md) · [tail cutter](svg-tail-cutter.md)

A checkbox right after the **☰ Layers** button: **Save changes after edit**
(Edit settings `autosave`, off by default, `iconSplitter.svg.editSettings.v1`).
On, every finished change of the open image is written to its SVG file at
once, in full — an interrupted app loses nothing.

| Rule | Owner |
|---|---|
| A finished change = the model differs from what was last handed over and no drag is in progress (a released drag, a pen click, a cut, Split, a fill, an undo / redo …). The whole file text is handed to the host; nothing changed = nothing written; switching the box on with unsaved changes writes them | `pathedit/useEditAutosave.ts` `useAutosave` |
| Says how it went beside the box: *Saving…*, *Saved ✓*, *Not saved — the file could not be written* (the next change tries again) | `SvgPathEditor.tsx` `AutosaveToggle` |
| The host writes one text after the other (never overtaking), and keeps the editor on the text it OPENED: a write makes the file be read again, which must not restart the session — its own undo history stays | `useAutosaveSession` (`put`, `source`) |
| History: autosave writes record nothing; when the image is left (Finish, Close, next / previous, the modal closing) the whole session is ONE `svgEdit` / `builderSvgEdit` step, opened text → last written text | `useAutosaveSession` (unmount), `svgedit.ts` `autosaveSvgEdit` / `recordSvgEdit`, `svgBuilder/iconedit.ts` `autosaveIconEdit` / `recordIconEdit` |
| Finish in a session that autosaved: written through the same queue (no step of its own), then closes | `AutosaveSession.save` |
| ← / → with changes never asks (they are saved): the changes go with the move. **Cancel** reads **Close** and keeps what is saved | `useRowMoves.ts` (`autosave`), `SvgPathEditor.tsx` `TopBar` |
| Discard & go, and Ctrl+Shift+X (discard, decline & next), put the opened text back | `AutosaveSession.discard`; hosts `SvgEditModal.tsx`, `svgBuilder/SvgBuilderIconEditor.tsx` |
| Offered only where the host passes `onAutoSave` (Generate SVG's modal, the builder's icon editor) | `SvgPathEditorProps.onAutoSave` |

## Limits

- An artwork that cannot be written yet (a shape of no object) is not saved; the note says so.
- An interrupted app keeps the file, not the undo step: the app's history lives in memory.

## Handles and tests

`<id>-autosave` (checkbox), `<id>-autosave-note`, `<id>-cancel` (reads Close while on).
Test: `pathedit_autosave.test.tsx`.
