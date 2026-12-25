# Is this icon in the database? — the note on Generate SVG's rows (2026-12-24)

Parent: [library database](library-db.md) · [Generate SVG](svg-generation.md) · the finished files' note: [Save to DB](library-save-to-db.md)

User: *"it should say clear in row … if it in DB now or it not. Or it was updated and need to be resaved."*

## What it says (`svg-db-{sourceId}`, under the review badge)

| Note | Meaning |
|---|---|
| **✓ In DB** (green) | the database has exactly the SVG the row shows |
| **Not in DB** (grey) | the database does not have this icon |
| **↻ Changed** (yellow) | it has the icon, but another SVG: edited, regenerated, another version chosen, or no SVG shown any more |

- An **approved** row on 🗄 Database: "Not in DB · save" / "↻ Changed · save to DB" is a button that saves this icon now — no
  review step, no Undo entry (the database's own [history](library-db-packages.md#history-window) has it). A failure is said in the note.
- Any other row: only text; ✓ Approve saves it. On 📁 Folders nothing is saved to the database, the tooltip says so.
- The tooltip names the version the database has and when it was saved.
- No note while the database does not answer (helper down, or an older one without the route).
- It is about the drawing. Titles, keywords and usage changed later are not compared.

## How it knows

`POST /library/icons/saved` → `{ icons: { id: [version, "size:time", saved at] } }`: brief, no SVG code. "size:time" is the SVG file's stamp when it
was saved. Generate SVG's scan has the stamp of every file (`Discovery.fileIndex`), so an unchanged icon needs no reading. A file written since the scan is looked at
once. When the stamps differ, the two texts decide (50 icons per request, each pair once): a copied folder or an edit taken back is not a change.

Asked when the tab opens or is come back to, when the switch changes, and after every approval, import or revert (`onLibraryChanged`).

## Fixed with it

Approving a **style** row never reached the database: a decision was followed through the source index, which knows base rows only. A decision now carries
its pair file's place (`reviewact.ts` `recOf`), so Undo and Redo follow it too. An approval that finds no approved SVG is logged (`approval-sync-left-out`); before it was silent.

Approving many at once read an icon's folder again for every icon (40 icons in one folder: 20 s). Now each folder is read once, 6 at a time, and saved in groups
(40 icons: 1 s; 683 icons: 1 s after their pair files are written), with a progress bar; the notes turn green group by group.

## Owners and tests

`src/library/dbnotes.ts` (answers, one per row), `src/svg/svgstamps.ts` (file stamps), `src/svg/useDbNotes.ts` (when), `src/svg/DbNoteLine.tsx` (the note),
`src/library/approvalsync.ts` `saveApprovedIcon`. Tests: `library_db_notes.test.ts`, `svg_db_note.test.tsx`, `library_approval_sync.test.ts`, `bridge_library_db.test.ts`.
