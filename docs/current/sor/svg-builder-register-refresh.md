# SVG Builder — Register refreshes from files (2026-12-01)

Follows the Register section of the builder docs. Owners:
`lib/svgBuilder/registerplan.ts`, `actions/register.ts`,
`lib/svgBuilder/presetjson.ts` (`resolveIcons`), `lib/svgBuilder/sheetsync.ts`
(`acceptedWhenValid`), `lib/svgBuilder/metadata.ts` (`acceptAllValid`),
`actions/artboardmetaedit.ts`, `upload/renameexport.ts` (`fitStemToDir`).
Tests: `svg_builder_register_refresh`, `svg_builder_register_sync` (the
hand-made folder flow), `export_stem_fit`, `svg_builder_sheet_sync`.

## Refresh

- **Checked templates are read again.** 🗂 Register with templates checked
  reads THEIR `template.json` and every `sheet.json` / `metadata.json` of
  their artboards again, whatever the app's fingerprints say (`force`). A
  plain Register (and the automatic one) still reads only files changed
  outside the app.
- **A name beats a stale id.** In `sheet.json` an icon entry is
  `{ "name", "id" }`. A person edits the name and leaves the id: when the name
  is another icon's name, that icon is meant. A name that matches nothing
  leaves the id's icon.
- **Unreadable edits are said.** An edited file that is not valid JSON is
  listed in the toast (`plan.unreadable`) instead of being skipped silently.

## Metadata from files

Metadata that arrives in a file — a new artboard folder's `metadata.json` (or
its `sheet.json` metadata), or an edited `metadata.json` — and passes
validation is **accepted as it arrives**. Invalid metadata stays a draft / an
edit for the user to fix.

**✓ Accept metadata (N)** (`builder-accept-metadata`, in the Final artboards
selection bar beside ✦ Generate metadata; N = checked artboards still waiting)
accepts every valid draft of the checked artboards. Invalid ones are left and
counted in the toast.

## Icons by grid cell or by drawn cell (2026-12-01)

`lib/svgBuilder/iconorder.ts`, test `svg_builder_icons_by_cell`. On a grid
with a big 2 × 2 icon a `sheet.json` may list its icons one per DRAWN cell
or one per GRID cell with null under the big icon and the big icon at the cell
its merge's `pick` names. The app writes the by-cell form, marked
`"iconOrder": "cells"`. The mark is not proof — tools keep it and write the
other form — so `iconOrderOf` asks the list first:

1. more entries than drawn cells: by cell;
2. an icon at a cell under a big icon: drawn;
3. null (or ended) at every such cell, an icon at a big icon's own cell: by cell;
4. otherwise the mark, default drawn.

Before, every list was read as drawn cells: a by-cell list shifted by three
per big icon — empty cells first, the last icons dropped (the user's 7 × 3
sheets: entries 0, 1 and 8 empty). A first fix trusted `"drawn"`; a tool then
wrote 21 by-cell entries under that mark and three icons were cut again.

## Export name the folder can write

The browser writes `<name>` through a temporary `<name>.crswap` twin (7
characters more) and Windows allows 260. `fitStemToDir` now probes with the
twin's length, shortens the working name too when a hand-made folder makes it
too long, and ends at `sheet` rather than returning a name that cannot be
written. Working names of at most 48 characters are trusted without a probe.

## No write over a file without a checked copy (2026-12-01)

User: "the app rewrites the json with the older version in the app — do not
rewrite the file, do a copy first, then read the copy to make sure old and new
are the same." Two causes, both closed; tests in `svg_builder_register_sync`
("no file is written over without a checked copy").

- **A lossy read made the file the app's own.** Register remembered the
  fingerprint of every edited file it read, also one it could not take in whole.
  From then on the file counted as the app's older copy and sync wrote the app's
  state over it. Now a `sheet.json` that is not valid JSON, or lists icons beyond
  its sheet's drawn cells (`SheetRead.overflow`, `RegisterPlan.overflow`), is
  read but NOT adopted: it stays an outside edit, the app never writes over it,
  and the Register toast says how many icons did not fit.
- **Writes kept no copy.** `sheetfiles.keepSheetCopy` copies the text about to
  be replaced into the folder's `.removed versions` (24 hours, `trashpurge.ts`),
  reads the copy back and compares it. Sync (`actions/sheetsync.ts`) calls it
  before every write over a different text; the stage (`actions/sheetjson.ts`)
  before replacing any text it did not itself write last. No good copy: the
  file is left, and sync says so.

## Big icons are the template's (2026-12-01)

The user's file was refilled with 21 icons and `"merges": []`. An artboard
cannot hold its own big icons (`parseOverrides` keeps plain values only), so
the list was read for a plain 7 × 3 grid and then drawn on the template's
merged one: shifted, three icons cut, empty cells elsewhere.
`sheetsync.withTemplateMerges` now sets the file's `config.grid.merges` to the
template's before the file is read, so the icon list is always read for the
grid it will be drawn on. Test: `svg_builder_icons_by_cell`, "a sheet.json
that drops its template's big icon".

## Every layout simulated (2026-12-01)

`tests/svg_builder_icon_lists_sim.test.ts` runs 1,848 grids (2–8 columns ×
2–5 rows; no big icon, one at every position with every pick, two to four at
once, merges the grid ignores) × 10 sheets each (full, random gaps, gaps
chosen to confuse), with its own model of the grid. Guaranteed:

- what the app saves reads back exactly, any gaps, any layout;
- a FULL sheet reads right per grid cell, per grid cell with filler icons
  under big icons, and per drawn cell, under every `iconOrder` mark;
- a by-cell list with gaps reads right when marked `"cells"`, or at full
  length when a big icon holds an icon;
- read against a template → saved → read again is stable, whatever merges the
  file carries.

Not decidable: a per-DRAWN-cell list whose gaps sit exactly where a by-cell
list is empty (1,843 of 18,480, almost all built on purpose). The app never
writes that form, and `sheetFormCurrent` makes sync write the app's own older
merged-grid files again in the by-cell form (copy kept first).

Found by the simulation: an entry that is no reference (a number, a list) was
skipped and moved every later icon one cell; it is an empty cell now.
