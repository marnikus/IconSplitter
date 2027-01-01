# Edit mode: undo and redo (one timeline)

[Path editor](svg-path-editor.md) · [objects, selecting](svg-edit-objects.md)

Owner: `src/lib/pathedit/session.ts` (`commit`, `record`, `recordPick`,
`undoSession`, `redoSession`); key handling in `keys.ts`. Tests:
`tests/pathedit_undo_timeline.test.ts` (order), `tests/pathedit_undo_every_op.test.ts`
(every operation), `tests/pathedit_select_undo.test.ts` (selection steps).

The session's history lives only while edit mode is open. Finish writes ONE
`svgEdit` step to the app's history ([path editor](svg-path-editor.md)).

## Beyond the session: what was saved (2027-01-01)

User: "if an icon was modified and saved it is impossible to undo." The window
owns the keyboard, so a saved change could only be undone in the list. Now
Ctrl+Z goes on when the session has nothing left (`svg/pathedit/editpast.ts`,
asked by `useModeKeys.pastKey`; Generate SVG's window and the builder's):

| the app's last step | Ctrl+Z | Ctrl+Shift+Z |
|---|---|---|
| made since the window was opened (save & next, decline & next) | the app's Undo; the window goes back to that icon | the app's Redo |
| anything else | the icon's drawing before its last save is **shown**; each press one save further back. Finish saves it as one new step, leaving asks and Discard keeps the file | forward again |

- Another icon's step from before the opening is never undone behind the window.
- Redo never throws away a change made in the window; a held key stops at the
  session's own steps.
- The line `<id>-past-note` says what was undone, that an earlier drawing is
  shown, or "Nothing earlier to undo for this icon" (the app's history has 100 steps).
- Tests: `svg_edit_past.test.tsx`.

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
