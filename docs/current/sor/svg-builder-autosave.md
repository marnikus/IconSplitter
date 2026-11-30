# SVG Builder — Auto-save (2026-11-30)

Owner: `src/svgBuilder/actions/autosave.ts`, `actions/leaveguard.ts`,
`actions/leave.ts`, `useSvgBuilder.ts` (`useAutoSave`, `useLeaveSteps`),
`SvgBuilderStageActions.tsx` (checkbox). Test: `svg_builder_auto_save`.

**Automatic save** (`builder-auto-save`, a checkbox beside **Automatic register**
in the header since 2026-12-01; before: on the stage's top-right) is the remembered pref `autoSave` (default off; only `true`
is read as on). While it is ticked:

- A pause of 600 ms after an edit saves the open artboard (else the edited
  template, with its folder's `template.json`), quietly. Ticking it saves the
  current edits at once. ✓ Save / ↺ Reset show only for that moment.
- Leaving edits — another template or artboard, ＋ Artboard, ✎ Edit main
  template — never asks Save / Discard: the leave guard sets the hidden dialog
  `leave-auto`, the edits are saved, then the step runs.
- Closing the page saves instead of asking the browser's leave question.
- A template edit is written into the template at once, so every artboard that
  follows it changes too; ＋ Save as new template keeps the original only when
  it is used before the edit is saved. Undo still works; the undone state is
  then saved as well.

Unticked, the Save / Discard / Cancel question works as before.

**Leave flow** (both modes): Save in the question saves, then the hidden
dialog `leave-go` lets one render pass before going on, so the next step sees
the saved lists. Before 2026-11-30, Save followed by ＋ Artboard wrote the
artboard list as it was before the save, losing the saved edit. A template
saved from the question now also writes its `template.json`, like ✓ Save.
