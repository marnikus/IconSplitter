# Regenerate and re-review marks in Generate SVG (2026-11-06)

[Generate SVG owner](svg-generation.md) · [results](svg-generation-results.md) · [remove row](svg-remove-row.md)

More **item statuses**, beside ✓ approved / ✕ declined / ⚠ needs-review:

| Status | Label | Button | Colour |
|---|---|---|---|
| `regen-overlaps` | Regenerate SVG — overlaps | ⧉ | orange |
| `regen-geometry` | Regenerate SVG — geometry | △ | cyan |
| `ai-polished` | Polished from AI — re-review | ✨ | pink |

## Contract

| Rule | Where |
|---|---|
| One catalog: `REVIEW_STATUSES` + `REVIEW_LABEL`; `isReview` accepts both, so the pair file keeps them (an older build reads them as unknown and derives the status) | `lib/svgmodel.ts` |
| Written like any decision: `decideReview` → the pair file, ONE `svgReview` history entry (Undo / Redo), announced to SVG to upload and Upload | `svg/reviewact.ts`, `svg/reviewundo.ts` |
| Not approved, so SVG to upload does not list the item and Upload hides its export | `upload/discovery.ts`, `lib/stockupload/discovery.ts` |
| A single-row mark auto-advances to the next pending row like ✓ / ✕ (pending / needs-review / ai-polished do not: the row is still to be looked at) | `reviewact.ts` `STILL_OPEN` |
| Review filter lists every status from the catalog; search matches the label ("overlaps", "geometry"); the tally counts both | `SvgListFilters.tsx`, `lib/svglist.ts`, `lib/svgfile.ts` |
| Regenerating still sets `needs-review` — the mark says why it had to be redone | `svg/runbatch.ts` |

**Polished from AI** (2026-12-25; user: *"add badge polished from AI - rereview"*): an AI cleaned the SVG up, a person looks at it again, then ✓ or ✕.
Set by hand — ✨ in the row, in the small preview's tools, `✨ Polished — re-review` for a selection; nothing in the app sets it by itself. A program that
polishes files outside the app can set it as `"review": "ai-polished"` in the pair file (`<name>.svg.json`, top level); the next scan shows it.
On 🗄 Database the mark takes the icon out of the database until it is approved again, as every status but ✓ does. Handles: `svg-ai-polished-<id>`,
`svg-ai-polished-selected`; class `ai-polished`. Tests: `svg_polished_status.test.tsx`.

One shortcut (2026-12-13): **Ctrl/⌘+Shift+G** marks the active row
`regen-geometry` (`svg/SvgHotkeys.ts`; needs a drawn SVG; silent behind a
dialog and in a text field) and the list moves on like any single mark. In the
SVG edit mode the chord stays Ungroup. A/D/W stay as they are. Test:
`svg_regen_geometry_hotkey.test.tsx`. Handles: `svg-regen-overlaps-<id>`,
`svg-regen-geometry-<id>`, `svg-regen-overlaps-selected`,
`svg-regen-geometry-selected`; badge/row classes `regen-overlaps`,
`regen-geometry`. Tests: `svg_regen_statuses.test.ts`.

## Deciding before an SVG exists (2026-11-17)

An AI image concept can be wrong before any vector is drawn, so ✕ decline —
and the ↺ reset back to no decision — judge the ITEM, not an SVG: both work
on a row with no generated version, as a row button, in the bulk bar
(`Decline selected`) and on the `d` hotkey. Approve, ⚠ needs-review and the
two regen marks, ✨ polished, judge an SVG and stay disabled until the row shows one
(`declinableCount` vs `decidableCount`; `reviewact.ts` `SVG_JUDGED`).
A pre-generation decline writes the pair file's `review` through the same
path as any decision (one `svgReview` entry, undoable, announced); the
Selection decision stays approved, so the row keeps its place in the list
with a Declined badge — and SVG to upload skips it like every unapproved
item. Toast and history say "item(s)" when any touched row has no SVG yet,
"SVG(s)" when all of them do. Handle: `svg-review-reset-<id>`.
Tests: `svg_review_before_svg.test.tsx`.
