# Activity bars — every long wait is visible (2026-11-03)

[Shared shell](shared.md) · [Job progress bars](process-progress.md)

Two kinds of bar, one frame (`src/ui/ProgressFrame.tsx`):

| | Job bar (`ProcessProgressBar`) | Activity bar (`ActivityBars`) |
|---|---|---|
| For | work with results: generation, image runs, register passes, splits, previews, metadata, export, download, stock upload | waits that freeze or block the page: folder scans, list loading, sheet imports, renders, saves, review writes |
| Controls | Cancel → Review results + ✕ | none |
| When done | stays until ✕ or the next run | **closes itself at once** |
| Sound | the shared bar's cue | the feature's own (unchanged) |

## How work gets an activity bar

- `src/lib/activity.ts` is the one app-wide list (`activities`,
  `beginActivity(source, label)` → `{update, end}`, `withActivity(source, label,
  work)` which ends in `finally`). Pure, no timers. `activityProgress` reads
  "3/10" or "3 of 10" from the label; otherwise the bar is indeterminate
  (sliding segment, "…" instead of a percent; no motion under reduced motion).
- Every tab mirrors its own busy text with `useBusyActivity(source, busy, skip?)`:
  Sheets (`sheets`), Batch (`batch`), Selection V2 (`selection`), Generate SVG
  (`svg`, skipping "Regenerating AI sources…" which has a job bar), SVG to upload
  (`upload`), Upload (`stock`), SVG builder (`builder`, 2026-12-15, skipping the
  artboard export's job). **New slow work that sets busy gets a bar with no
  extra code**; the bar ends when busy clears or the tab unmounts.
- Slow work that sets no busy text uses `withActivity`: Generate SVG review
  decisions, Selection V2 bulk decisions and Retry, Batch review-outcome writes.
- `ActivityBars` renders once at the top of `Workbench` (above the job-bar
  mounts), so the wait is visible from every tab.

The in-tab busy pills (`batch-busy`, `v2-busy`, Sheets overlay) are kept.

<a id="file-loads"></a>

## File loads — RULE 28 (2026-12-15)

[RULE 28](../rules/PROGRESS.md#rule-28): more than one file read = visible
progress. Found on 2026-12-15: the SVG builder never mirrored its busy text
(only a small toast at the bottom), its scan had no counts, and three reads
were silent — the icons of the artboard pictures, the Register walk of
`_artboard_sheets` (also automatic after every scan) and the JSON sync after it.

`src/lib/fileload.ts` is the one reporter, on top of `lib/activity`:

- `beginFileLoad(source, label, { total?, delayMs? })` → `{ expect(n), settle(n),
  end() }`. The bar reads "label · done of total" (or "label…" before a total
  is known); `expect` grows the total while folders are discovered. Published
  at most every 80 ms, always for the last file. `delayMs`: the bar opens only
  if the read still runs after it — a quick read never flashes.
- `withFileLoad(load, work)` ends the bar in `finally`.
- `countedLabel(label, total, publish)` → `tick(n)`: the same words for work
  that reports through a tab's busy text (one bar, not two).

Wired in the SVG builder (source `builder`, bar detail "SVG builder"):

| Read | How it shows |
|---|---|
| any busy text (scan, export preparation, metadata requests) | `useBusyActivity("builder", …)` in `SvgBuilderPanel` (the export job keeps its job bar) |
| scan (`discovery.ts`) | busy: "Scanning folders for approved SVGs…" → "Reading icon details · N of M" → "Reading icon index and usage · N of M" |
| icons of the stage / list / strip pictures (`useLoadSvgTexts.ts`) | FileLoad "Loading icons for the previews · N of M" |
| 🗂 Register and the automatic register (`actions/register.ts`) | FileLoad "Reading template and artboard folders · N of M" |
| JSON sync (`actions/sheetsync.ts`) | FileLoad "Checking the sheets' JSON files · N of M" |
| folder moves of remove / undo (`actions/sheetlists.ts`) | FileLoad "Moving sheet folders · N of M" |
| icon-map refresh, trash clean-up | FileLoad without a count |

Wired in the other tabs (audit of 2026-12-15):

- **List previews** — every tile's own one-file read goes through
  `trackPreviewRead` (`lib/previewload.ts`, a `pooledFileLoad`): one bar
  "Loading previews · N of M" (detail "Lists") for the burst a scan, scroll or
  filter starts. Call sites: `selection/thumbs.ts` (Selection V2 and Generate
  SVG images), `svg/usesvgtext.ts` (SVG previews of Generate SVG, SVG to upload,
  Upload), `batch/useBatch.ts`, `stockupload/StockUploadPreview.tsx`,
  `StockUploadHistoryFiles.tsx`.
- **Counted FileLoads** — tail cutter (`svg/tailcut/cutactions.ts`), regenerate
  confirmation codes (`svg/regencodes.ts`), metadata confirmation previews
  (`upload/metapreview.ts`).
- **Uncounted FileLoads** — combined-folder membership
  (`svg/usefoldermembership.ts`), undo / redo that rewrites files
  (`state/HistoryProvider.tsx`, detail "Undo / redo").
- Still only their dialog's own text (not a top bar): the image-regeneration
  reference preparation and the contact-sheet pager of Generate SVG.

Tests: `file_load_progress.test.tsx`, `file_load_pool.test.ts`; guard
`file_load_rule.test.ts` (a builder file that reads inside a loop must be listed
there with how it is shown).

## One bar on top (2026-11-09)

`ProgressFrame` seats every bar (activity or job) in `lib/barstack` via
`ui/useBarStack`. The **oldest** bar is main; the rest stay mounted but `hidden`
(lifecycle and cues keep running). The main bar shows ▲/▼ (`bar-stack-prev`,
`bar-stack-next`) and a note `bar-stack-note` ("+2 more: title 40% · …"). A pick
holds until that bar closes; closing the main bar shows the next. A new `runId`
is a new, newest bar. Test: `bar_stack.test.tsx`.

## Remove unsuccessful uploads bar

`stockupload/removalprogress.ts` runs three steps (badges, history files, site
statuses) for one stock; `StockRemovalProgress` is its job bar
(`stock-removal-progress-*`): title names the stock, the finished detail says
"N badge(s) removed · N history file(s) removed". Stays until ✕. Test:
`stockupload_removal_progress.test.tsx`.

## Handles

`activity-bars`; per activity `activity-<source>-progress-{header,title,file,
track,percent}` (+ `completed`, `remaining` when counted); the track carries
class `indeterminate` without a count.

## Tests

`activity_bars.test.tsx`: store lifecycle and counts, `withActivity` on throw,
busy-driven show/count/auto-close, job-bar skip, unmount cleanup, and the wiring
of every tab and busy-less write path.
