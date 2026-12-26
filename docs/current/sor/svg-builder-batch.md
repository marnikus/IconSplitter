# SVG Builder — ＋ N Artboards (2026-11-30)

Owner: `src/svgBuilder/actions/batchartboards.ts` (action, folder progress),
`src/lib/svgBuilder/batchpick.ts` (pure pick), `SvgBuilderAddCount.tsx` (field,
button words). Tests: `svg_builder_batch_pick`, `svg_builder_batch_artboards`,
`svg_builder_add_count_field`.

## The count

A number field (`builder-artboard-count`, 1–50) sits joined to the stage's
**＋ Artboard** (`builder-editing-add-artboard`). It is the remembered pref
`addCount` (validated on read; anything else → 1). Typing keeps the text (a
cleared field never snaps back); only a whole number 1–50 is committed, and
leaving the field shows the committed one. Every ＋ button that adds an
artboard — the stage's, a template row's (**＋ N Artboards**) and the artboard
list's (**＋ Add N artboards**) — names the count when N ≥ 2 and makes that
many. The leave dialog's Save / Discard continues with the same count.

- **N = 1**: unchanged — one new artboard with one random start icon.
- **N ≥ 2**: up to N artboards of the template, every cell filled, in ONE
  undo step; the first one opens. **Only full artboards are made** (user,
  2026-11-30): when fewer are possible (say 4 of 10), only those are made and
  the toast warns `⚠ Only 4 of 10 made: <why>`; none possible → nothing made. The artboard limit (400) clamps the batch and the
  toast says so.

## The pick (`batchSheets`)

- Every icon in the batch is **different**, and one object appears in one
  style at most (`apple` and `apple~colored_wiggle` count as the same object).
- **Least used first**: saved use (`<svg>.usage.json`, exported artboards)
  plus pending use (icons on artboards not exported yet). As many icons as the
  sheet **draws**: a big icon over 2 × 2 is one cell (`artboardcells.ts`
  `drawnCells`). An icon past the drawn cells (the template got a big icon
  later) is on no sheet: neither pending nor counted on export (`uncounted`).
- On equal use, the icon **least like** the icons already on that sheet wins:
  greedy max cosine of the indexed image vectors (Icons indexing). Unindexed
  icons count as the average closeness of the indexed ones.
- Ties fall to a seeded random draw. Excluded icons and unchecked STYLES are
  never used. Picking stops at the first sheet the library cannot fill —
  never a half-filled artboard, never a repeat (`missing` counts the rest).

## Style set templates (`styleSetSheets`)

Each artboard shows a **different object** in the styles checked in SET
STYLES. Only objects with a checked style for EVERY cell are used (3 cells →
3 styles at least), least used first, then least like the objects already
chosen. Fewer such objects than asked → only that many artboards, with the
warning (fewer cells or more checked styles make more).

## Folders

After the batch is made, each artboard's folder is written one by one under a
live, cancellable `ProcessProgressBar` (the builder export bar,
`kind: "create"`, prefix `builder-export`); a stopped run leaves the rest to be
made on first use. The header's Export button keeps its own label meanwhile.
A running export is never cancelled for this: the folders are then left to be
made on first use and the toast says so. Picking is synchronous on the click
(about 1 s for 50 × 32 cells over 1700 indexed icons).
