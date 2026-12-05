// rundownload.ts — Generate SVG "Download" (2026-12-05, user): saves the checked
// rows' shown SVG and chosen AI source image (the ticked types) into the picked
// folder, one file after another, through the tab's download bar. The source
// files are only read; nothing in the opened folder changes. A name already in
// the target folder is never overwritten (lib/svgdownload numbers the copy).
// Cancel stops before the next file; what was saved stays.

import { isCombinedRoot, membersOf } from "../../lib/combinedroot";
import { listChildNames, readBytesAt, writeFileNew, type DirHandleLike } from "../../lib/fs";
import { createProcessReporter, type ProcessProgress } from "../../lib/processprogress";
import { publishProcess } from "../../lib/processslot";
import { planDownload, type DownloadFile, type DownloadItem, type DownloadKind } from "../../lib/svgdownload";
import { downloadSlot, type DownloadProgress } from "./downloadprogress";

export interface DownloadJob {
  /** The tab's owner object: its bar and its Cancel. */
  owner: object;
  root: DirHandleLike;
  dest: DirHandleLike;
  /** The folder's full path, or its name when the path is not known. */
  where: string;
  items: readonly DownloadItem[];
  kinds: readonly DownloadKind[];
}

const stops = new WeakMap<object, { requested: boolean }>();

/** The bar's Cancel: the download stops before its next file. */
export function cancelDownload(owner: object): void {
  const stop = stops.get(owner);
  if (stop !== undefined) stop.requested = true;
}

/** One file: true when it was saved. */
async function saveOne(job: DownloadJob, file: DownloadFile): Promise<boolean> {
  const bytes = await readBytesAt(job.root, file.from);
  if (bytes === null) return false;
  try {
    await writeFileNew(job.dest, file.name, new Blob([bytes as BlobPart]));
    return true;
  } catch {
    return false;
  }
}

export async function runDownload(job: DownloadJob): Promise<void> {
  const stop = { requested: false };
  stops.set(job.owner, stop);
  const plan = planDownload(job.items, job.kinds, await listChildNames(job.dest).catch(() => []));
  const state: Omit<DownloadProgress, keyof ProcessShape> = { current: "", saved: 0, failed: 0, noSvg: plan.noSvg, where: job.where };
  let last: ProcessProgress = { runId: "", done: 0, total: 0, status: "running" };
  const emit = () => publishProcess(downloadSlot(job.owner), { id: last.runId, done: last.done, total: last.total, status: last.status, ...state });
  const reporter = createProcessReporter(plan.files.length, (p) => { last = p; emit(); });
  try {
    for (const file of plan.files) {
      if (stop.requested) break;
      state.current = file.name;
      emit();
      if (await saveOne(job, file)) state.saved += 1; else state.failed += 1;
      reporter.advance();
    }
    reporter.finish(stop.requested ? "cancelled" : "completed");
  } catch {
    reporter.finish("failed");
  }
}

type ProcessShape = Pick<DownloadProgress, "id" | "done" | "total" | "status">;

/**
 * Is `dest` the opened folder or inside it (a member of a combined one too)? Its
 * copies would then be found by the next scan or Register pass — the popup says so.
 */
export async function insideOpened(root: DirHandleLike | null, dest: DirHandleLike): Promise<boolean> {
  if (root === null) return false;
  for (const r of isCombinedRoot(root) ? membersOf(root) : [root]) {
    const resolve = (r as unknown as { resolve?: (h: DirHandleLike) => Promise<unknown> }).resolve;
    if (typeof resolve !== "function") continue;
    const answer = await resolve.call(r, dest).catch(() => null);
    if (Array.isArray(answer)) return true;
  }
  return false;
}
