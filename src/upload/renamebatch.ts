// renamebatch.ts — the ONE loop behind ✎ Rename for upload in all three tabs
// (SVG to upload, SVG builder, Upload). 2026-12-08, user, 998 icons: "it should
// never take so long". Each tab had its own copy of a loop that, per item,
//   * waited a timer tick (4 ms in a busy tab, a full second in a hidden one),
//   * rewrote the whole saved name list and woke every row that shows a name,
//   * re-rendered the whole table (SVG to upload) or saved the whole artboard
//     list again (SVG builder) —
// work that grows with the SQUARE of the selection. Now: a few items run at once
// (the disk waits, not the page), the page is given a breath only when it is due
// one (so the bar still moves and Cancel still answers), and what the tab keeps
// is collected and applied ONCE in `flush` — also when the run is cancelled or an
// item fails, so nothing renamed on disk is ever missing from the list.
import {
  beginRenameRun, yieldRenameProgress, type RenameItemOutcome, type RenameSource, type RenameSummary,
} from "./renameprogress";

/** Items in flight at once: each is a handful of small disk calls in its own folder. */
export const RENAME_LANES = 4;
/** The page gets a breath when this much time passed since the last one. */
const BREATH_MS = 40;

export interface RenameBatchJob<T> {
  source: RenameSource;
  items: readonly T[];
  label: (item: T) => string;
  /** One item, on disk only; what the tab must remember is collected by the caller and applied in `flush`. */
  rename: (item: T) => Promise<RenameItemOutcome>;
  /** Once, after the last item (or the cancel): the tab's lists and stores brought in step. */
  flush: () => void | Promise<void>;
}

const now = (): number => (typeof performance === "undefined" ? Date.now() : performance.now());

/** A breath for the page, but only when one is due. */
function breather(): () => Promise<void> {
  let last = now();
  return async () => {
    if (now() - last < BREATH_MS) return;
    last = now();
    await yieldRenameProgress();
  };
}

const failed = (error: unknown): RenameItemOutcome => ({ kind: "failed", reason: error instanceof Error ? error.message : "could not rename" });

export async function runRenameBatch<T>(job: RenameBatchJob<T>): Promise<RenameSummary> {
  const run = beginRenameRun(job.source, job.items.length);
  const breathe = breather();
  let next = 0;
  const lane = async (): Promise<void> => {
    while (!run.isCancelled() && next < job.items.length) {
      const item = job.items[next++];
      run.startItem(job.label(item));
      await breathe();
      if (run.isCancelled()) return;
      run.record(await job.rename(item).catch(failed));
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(RENAME_LANES, job.items.length) }, lane));
  } finally {
    await job.flush();
  }
  return run.finish();
}
