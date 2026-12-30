# Review-list state sorting

## The one direction arrow (2026-11-02)

Generate SVG's list carries a single direction control (`svg-sort-dir`) beside
Sort by. It reverses whichever order is in force — value orders, the two
created-time orders and the four grouped state sorts — and it is applied after
the filters, so "newest first" and every other direction also holds inside a
narrowed list. Picking another order restores that order's own direction
(newest/highest first for time, cost and groups; A→Z for filename, generation
and review). A flipped group **swaps its blocks** and keeps the names readable
inside each block. Rows with no timestamp at all stay last in both directions,
and equal rows fall back to the path, so an order is never left to chance.
`naturalDir`/`sortDirOf` in `lib/svglist.ts` are the single source of those
rules; the model stores `sortDir` beside `sort` and repins on both changes.

## Created-time orders (2026-11-02)

**SVG created** (`svg-created`) and **AI source created** (`ai-created`) sort by
when the artwork the row shows actually came into being, not by when a record was
written:

- SVG: the shown version's own file time. A version **registered** from disk keeps
  the file's `lastModified` (`fileTime`, additive in the version record); a
  generated version uses its completion time, else its request time. Registering
  a year-old artwork therefore sorts as last year's work.
- AI source: the accepted image version's `updatedAt` (found files keep their own
  file time too), else the AI file's modification time from the scan fingerprint.
- A row with no SVG has no `svg-created` time and sorts last, never first.

Applies to Batch, Selection V2, Generate SVG and SVG to upload. (2026-12-29: SVG to upload in fact had no such
order; it, Upload and Final artboards now sort **Newest / Oldest created first** by the same rule, moved to
`lib/createdtime.ts` — [created range](list-created-range.md).) Single sheets has
no checkable review list and is unchanged. These are **sorts, not filters**: no
rows disappear, checks do not change, and active/anchor remain independent.

## Group definitions and reversal

- **Selected** means the canonical checkbox state, never the active highlight.
  Batch uses case-insensitive root-relative paths, Selection V2 pair ids, and
  SVG/Upload source ids. Hidden checks stay checked but cannot create visible rows.
  Batch's legacy processing `row.selected` mirror is not the sort's source of truth.
- **Approved** means `review === approved` for Batch/Generate SVG and
  `decision === approved` for Selection V2. Pending, absent, declined, warning
  and needs-review states all belong to **not approved**; this differs from the
  existing multi-state review/status ranking sorts.
- In **SVG to upload only**, approved means **metadata state accepted**. Generated,
  empty, pending, invalid and interrupted metadata are not accepted. Exported/
  processed status and source SVG approval do not decide this group; all listed
  source artwork is already approved by discovery.

Batch and Selection V2 add **Selection** and **Approval** to Sort by. Their existing
Order selector says **Not selected first / Selected first** or
**Not approved first / Approved first** (`asc` / `desc`), including in history.
Generate SVG and Upload add four explicit Sort by options: **Selected first**,
**Not selected first**, **Not approved first**, **Approved first** (`selected`,
`unselected`, `unapproved`, `approved`). Existing sorts/defaults are preserved.

Ties use existing ascending path/name order (including its id fallback where
present), independent of group direction. Sorting copies arrays; it never rewrites sidecars, versions,
metadata, source files or selection. Batch/Selection stored sort parsing accepts
the new keys and still rejects unknown values. Existing persistence/history
policies remain, with no new storage schema.

## Live updates, navigation and performance

Explicit state sorts regroup as checks/approval change, including undo/redo.
Generate SVG bypasses its normal pin **only for the four new state sorts**;
normal generation/date/name/status/cost sorts keep the existing pinned behavior.
Selection's auto-next computes the same pre-decision checked order the panel
showed; closest pending below/no wrapping remains [review navigation](review-navigation.md).

Checked ids are indexed once per sort, not searched per comparator. Selection
subscriptions and visible memo dependencies include checks **only while sorting
by selection**. Ordinary sorts retain memoized list identities and
[large-list selection projection](selection-performance.md), rather than doing
sort/preview work on each checkbox change. No extra file reads/provider requests,
selection mutations, hidden controls, virtualized rows or deferred updates.

## Problems first (2026-12-29)

User: *"add the option sort by warning / problematic items"*. `problems` in the Sort of Upload (`stock-sort`) and of the SVG builder's Final artboards
(`builder-artboard-sort`): the rows with a warning on top, the worst first; nothing is hidden, and equal rows keep the usual order.

- **Upload** (`stockupload/problems.ts`): a declined or deleted icon, an empty cell or lines missing in the files → a file missing for a stock the app sends
  to (`wantedfiles.ts`) → no accepted texts → not renamed for upload → files older than the drawing → declined by a stock → waits for a [second attempt](stock-upload-second-attempt.md).
- **Final artboards** (`artboardProblem` in `lib/svgBuilder/artboardfilter.ts`): an empty cell of a deleted icon → texts that did not pass; templates by their first sheet.
- SVG to upload has it as **Package status**: failed, cancelled, partial and stale before the rest. Tests: `problems_first`, `stockupload_database_mode`.

**⚠ Problems only** (2026-12-29, user: *"add option not sort by problems first but as checkbox display - problem items
only"*): a FILTER checkbox beside the Sort of Upload (`stock-problems-only`) and Final artboards
(`builder-artboard-problems-only`), shared `ui/ProblemsOnlyBox.tsx`. Ticked, only the rows the rule above finds a problem in
are listed (`hasProblem` / `problemTest` in `stockupload/problems.ts`, `hasArtboardProblem` in `lib/svgBuilder/artboardfilter.ts`);
Problems first stays a sort. It combines with every filter (AND), counts in "N of M shown" / the *shown* chip, the selection
follows the shown rows, × Clear filters / Reset filters unticks it, and it is remembered (`filter.problemsOnly` of
`iconSplitter.stockUpload.listView.v1`, `problemsOnly` of `iconSplitter.svgBuilder.artboardsView.v1`; anything but `true` = off).
Not an undo entry: no filter change of these lists is. A factory line never keeps it. Nothing with a problem → the list says
"No packages with problems match …" / "No artboards with problems match …". Upload's facts are read when either is on
(`useProblemRank(on, …)`). Tests: `problems_first`, `stockupload_ui`, `svg_builder_artboard_filter_ui`.
**↻ Changed** (2026-12-30) has its own page: [Changed filter](list-changed-filter.md).

## Source and test owners

`lib/statesort.ts` owns binary stable grouping, sort predicates/menu values and
two-control direction labels. Existing `batchsort`, `reviewsort`, `svglist` and
`upload/rowlist` retain tab semantics and tie ordering. `state/useSortChecks.ts`
subscribes Batch/Selection to checks only when required. Their view hooks and
SVG/Upload derived views pass canonical checks into the pure sorts.

- `tests/list_state_sort.test.ts`: both directions in all four sorts, mixed
  non-approved states, hidden/case-insensitive checks, canonical versus legacy
  state, accepted metadata versus processed/source-approved, input immutability,
  stored parse/rejection and honest history labels.
- `batch_selection_v2`, `selectionv2_ui`, `svg_ui`, `upload_ui`: real-panel sorting,
  live check and approval transitions, both directions, preserved checks, Batch
  undo and Selection's pre-decision next-pending order. Upload uses an explicitly
  confirmed fake transport and verifies one send; no live provider is called.
- Existing sort, rowmodel, SVG pin, selection-response and native performance
  suites retain their original assertions/budgets.

[Plan and verification](../../archive/2026-10-26-list-state-sorting/README.md).
