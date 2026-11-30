# SVG edit mode — join areas (Ctrl+Shift drag, 2026-11-30)

Owners: `lib/pathedit/join.ts` (pure join), `lib/pathedit/joingesture.ts`
(press / move / release), `boolean.ts` `reshapeGroup`, `overlaymarks.ts`
`joinAreaMarks`. Test: `pathedit_join_areas`.

The counterpart of the Alt+Shift fill cut ([cuts](svg-edit-cuts.md)), like
Illustrator's Shape Builder:

- **Ctrl+Shift + drag** with the Select tool, starting on a painted closed area
  (not on a line or a point: there Ctrl keeps inserting / toggling anchors).
- Every closed area the pointer passes is collected and outlined in green.
- On release they join into ONE object: the one painted on top where the drag
  started. It keeps its own element and colour; every other painted object
  loses those areas (one left with none is gone). One undo step; nothing is
  recorded when nothing changes. The point selection is cleared (the outlines
  were rebuilt).
- Isolate mode: only the isolated objects bound areas or give them up; locked
  objects stay byte for byte (`isolate.ts` `onFreeLines`).
- A drag starting on an area nothing paints does nothing (no colour to give).
