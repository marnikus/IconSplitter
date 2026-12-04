# Edit mode: undo and redo (one timeline)

[Path editor](svg-path-editor.md) · [objects, selecting](svg-edit-objects.md)

Owner: `src/lib/pathedit/session.ts` (`commit`, `record`, `recordPick`,
`undoSession`, `redoSession`); key handling in `keys.ts`. Tests:
`tests/pathedit_undo_timeline.test.ts` (order), `tests/pathedit_undo_every_op.test.ts`
(every operation), `tests/pathedit_select_undo.test.ts` (selection steps).

The session's history lives only while edit mode is open. Finish writes ONE
`svgEdit` step to the app's history ([path editor](svg-path-editor.md)).

## Steps

- **Edits:** every change of the drawing is one step: anchors, segments and
  curve handles moved, a point's type changed (Ctrl+click, Alt on a smooth
  handle), points inserted or deleted, cut, paste, Draw, the box (scale,
  rotate, skew), nudges, fills and colours, Expand, Divide, Group, Ungroup,
  Combine, Split, layer order, cuts. A drag is one step on release.
- **Selection:** a change of the selection alone is a step of its own.
- **Merged on purpose:** arrow presses within 0.8 s are one step, but only when
  nothing else happened since the previous nudge (no undo, click or edit).
  Colour changes in a row from the colour bar are one step the same way.
- **No step:** a press or drag that changes nothing, the tool, isolate mode,
  transform mode and its anchor point ([transform](svg-edit-transform.md)).

## One timeline (2026-12-04)

Edits (`undo` / `redo`, models) and selection steps (`picks` / `repicks`) are
kept apart, but ordered on one timeline. `EditSession.edits` counts the edits
applied since the session began (commit / record / redo +1, undo −1) and is
never capped. A selection step stores that count as `at`.

- **Ctrl+Z** takes back the newest step: the last selection step when it was
  made after the last edit (`at ≥ edits`), else that edit.
- **Ctrl+Shift+Z / Ctrl+Y** brings back the step undone last in the same order.
- **Cap:** at most 50 edits and 50 selection steps; the oldest go first.

Why: the selection step used to store the edit stack's LENGTH, which stops at
50. Past 50 edits every selection looked newer than every edit, so Ctrl+Z
walked back through selections while a curve-handle change stayed (user
report, 2026-12-04).

`commit` records a step when the drawing, the layer order, the paint and
groups, or the point types differ from before (`sameDrawing`).
