// filetransfers.ts — one target's files, one upload at a time. The Getty ESP target
// sends one icon per request. FTPS/SFTP sites (Shutterstock, Adobe Stock) take one
// file per request, but the run still walks them **100 icons per batch**: each
// batch is drawn from what is left when Random batches is on, mixed inside itself,
// and every icon travels under a shuffled number in front of its real name — the
// row, the log and the history keep the real one. One icon = all its files or none
// (icontransfer.ts).

import type { BridgeUploadResult } from "../lib/stockupload/bridgeclient";
import { gettyWebBatchLabel } from "../lib/stockupload/gettyweb";
import { planIconBatches } from "../lib/stockupload/iconbatches";
import type { PlannedTransfer, StockUploadPlan } from "../lib/stockupload/plan";
import { stagedFileName } from "../lib/stockupload/shufflenames";
import type { StockFtpPreset } from "../lib/stockupload/types";
import type { ItemTracker, NetworkCtx, RunCounters, UploadBatchDeps } from "./batchtypes";
import { groupEspTasks, uploadEspGroup } from "./esptransfer";
import { sendIcon, type IconFile, type IconSendCtx } from "./icontransfer";
import { markUploadInFlight } from "./journal";
import { flushTargetStatuses, recordTaskResult, reportNetworkCertificate } from "./statusflush";

/** One icon for the Getty ESP API: all its files in one request. */
function uploadGroup(ctx: NetworkCtx, tasks: PlannedTransfer[]): Promise<BridgeUploadResult> {
  const { plan, target, deps, creds, sessionKey, itemsById } = ctx;
  return uploadEspGroup({
    tasks, missing: plan.skippedMissing.filter((m) => m.targetId === target.id), root: deps.root, bridgeUrl: deps.bridgeUrl, target, creds, sessionKey,
    signal: deps.signal, uploadFn: deps.uploadFn, item: itemsById.get(tasks[0].itemId), combine: combineFor(ctx),
  });
}

const combineFor = ({ plan, target }: NetworkCtx): boolean => plan.combineByTarget?.[target.id] ?? plan.combineTitleDescription;

/** One tracker per icon of a target, counting the files that icon should send. */
export function buildTrackers(targetTasks: readonly PlannedTransfer[]): Map<string, ItemTracker> {
  const map = new Map<string, ItemTracker>();
  for (const task of targetTasks) {
    const prev = map.get(task.itemId) ?? { expected: 0, succeeded: [], lastError: null };
    prev.expected += 1;
    map.set(task.itemId, prev);
  }
  return map;
}

/** The local ESP stage is not an upload: every file of that target says so. */
export function rejectLocalEspStage(
  plan: StockUploadPlan, target: StockFtpPreset, deps: UploadBatchDeps, counters: RunCounters,
): void {
  const tasks = plan.tasks.filter((task) => task.targetId === target.id);
  const trackers = buildTrackers(tasks);
  const result = { ok: false as const, reason: "Local staging is not an upload. Select the Getty ESP API connection." };
  for (const task of tasks) recordTaskResult(task, result, { target, trackers, counters, deps });
  flushTargetStatuses(target.id, trackers);
}

/** The Getty ESP target: one icon (JPEG plus its EPS) per request. */
export async function runNetworkGroups(ctx: NetworkCtx): Promise<number> {
  const { target, targetTasks, deps, counters, trackers } = ctx;
  let uploaded = 0;
  for (const tasks of groupEspTasks(targetTasks)) {
    if (deps.signal.aborted) break;
    markUploadInFlight(tasks[0].itemId, target.id);
    const res = await uploadGroup(ctx, tasks);
    if (!res.ok) reportNetworkCertificate(res, target, deps);
    else uploaded += 1;
    for (const task of tasks) recordTaskResult(task, res, { target, trackers, counters, deps });
  }
  return uploaded;
}

/** One icon of one batch: its files with the names they travel under, and the batch it belongs to. */
interface BatchIcon { files: IconFile[]; batch: string }

/**
 * Every icon the target gets, in the order its batches carry them. With Random
 * batches on the icons are drawn, mixed inside the batch and numbered 0001, 0002,
 * … across the whole run — and the run then uploads **in that numbered order**,
 * so the folder the site lists reads 0001, 0002, 0003 exactly as planned. With
 * the box off the list order and the real file names go out untouched.
 */
function batchIcons(ctx: NetworkCtx): BatchIcon[] {
  const icons = groupEspTasks(ctx.targetTasks);
  const randomize = ctx.deps.gettyWebRandomBatches === true;
  const names = icons.map((tasks) => tasks[0]?.fileName ?? "");
  const batches = planIconBatches(icons.length, {
    maxIcons: ctx.deps.ftpMaxIcons, randomize, stable: randomize,
    rng: ctx.deps.gettyWebRandomFn, nameOf: (index) => names[index],
  });
  const out: BatchIcon[] = [];
  let numbered = 0;
  batches.forEach((batch, position) => {
    const label = gettyWebBatchLabel({ index: position + 1, total: batches.length });
    for (const index of batch) {
      numbered += 1;
      const files = icons[index].map((task) => ({ task, fileName: randomize ? stagedFileName(numbered, task.fileName) : task.fileName }));
      out.push({ files, batch: label });
    }
  });
  return out;
}

/**
 * The FTPS/SFTP target: one file per request, walked as 100-icon batches. The
 * shuffled name is only what the site receives — the row is still told the real
 * name, so a failure names the file the user knows.
 */
export async function runFileBatches(ctx: NetworkCtx): Promise<number> {
  const { target, deps, counters, trackers, creds, sessionKey, itemsById } = ctx;
  const send: IconSendCtx = { target, creds, sessionKey, itemsById, deps, combine: combineFor(ctx) };
  let uploaded = 0, stopped: string | null = null;
  for (const icon of batchIcons(ctx)) {
    if (deps.signal.aborted) break;
    markUploadInFlight(icon.files[0].task.itemId, target.id);
    stopped = await sendIcon(icon.files, send, stopped, (file, res) => {
      if (res.ok) uploaded += 1;
      recordTaskResult(file.task, res, { target, trackers, counters, deps, batch: icon.batch });
    });
  }
  return uploaded;
}
