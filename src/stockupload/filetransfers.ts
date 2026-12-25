// filetransfers.ts — one target's files, one upload at a time. The Getty ESP target
// sends one icon per request. FTPS/SFTP sites (Shutterstock, Adobe Stock) take one
// file per request, but the run still walks them **100 icons per batch**: each
// batch is drawn from what is left when Random batches is on, mixed inside itself,
// and every icon travels under a shuffled number in front of its real name — the
// row, the log and the history keep the real one.

import { uploadBridgeFtps, type BridgeUploadResult } from "../lib/stockupload/bridgeclient";
import type { FtpCredentials } from "../lib/stockupload/credvault";
import { gettyWebBatchLabel } from "../lib/stockupload/gettyweb";
import { planIconBatches } from "../lib/stockupload/iconbatches";
import type { PlannedTransfer, StockUploadPlan } from "../lib/stockupload/plan";
import { rf123StopReason } from "../lib/stockupload/rf123";
import { stagedFileName } from "../lib/stockupload/shufflenames";
import type { ExportedItem, StockFtpPreset } from "../lib/stockupload/types";
import type { ItemTracker, NetworkCtx, RunCounters, UploadBatchDeps } from "./batchtypes";
import { groupEspTasks, uploadEspGroup } from "./esptransfer";
import { markUploadInFlight } from "./journal";
import { flushTargetStatuses, recordTaskResult, reportNetworkCertificate } from "./statusflush";
import { resolveTransferBytes } from "./transferpayload";

interface TaskCtx {
  target: StockFtpPreset;
  creds: FtpCredentials;
  sessionKey: string;
  combine: boolean;
  itemsById: ReadonlyMap<string, ExportedItem>;
  deps: UploadBatchDeps;
}

const AGAIN_MS = 1000;

/** The line broke, or the server said "try again" (an FTP reply 4xx) — not a refusal of this file or of the sign-in. */
const lineBroke = (code: string, reason: string): boolean =>
  code === "network" || code === "timeout" || (code === "ftp" && /: 4\d\d\b/.test(reason));

/**
 * FTPS and FTP (Shutterstock, 123RF): a file whose connection broke goes once more. The helper has dropped that connection, so this
 * is a new one, and the same name replaces what had arrived. In November up to 38 % of a run was lost this way.
 */
async function sendOnceMore(ctx: TaskCtx, send: () => Promise<BridgeUploadResult>): Promise<BridgeUploadResult> {
  const first = await send();
  if (first.ok || !ctx.target.protocol.startsWith("ftp") || !lineBroke(first.code, first.reason) || ctx.deps.signal.aborted) return first;
  await new Promise((resolve) => { setTimeout(resolve, AGAIN_MS); });
  return ctx.deps.signal.aborted ? first : send();
}

type FileResult = { ok: true } | { ok: false; reason: string; code?: string };

/** One file on the wire; `fileName` may be the shuffled one the site receives. */
async function runSingleTask(
  task: PlannedTransfer, ctx: TaskCtx, fileName: string,
): Promise<FileResult> {
  const item = ctx.itemsById.get(task.itemId);
  if (!item) return { ok: false, reason: "item no longer present" };
  const payload = await resolveTransferBytes(ctx.deps.root, item, task, ctx.combine);
  if (!payload.ok) return payload;
  const upload = ctx.deps.uploadFn ?? uploadBridgeFtps;
  const res = await sendOnceMore(ctx, () => upload({
    bridgeUrl: ctx.deps.bridgeUrl, preset: ctx.target, creds: ctx.creds,
    fileName, bytes: payload.bytes, sessionKey: ctx.sessionKey, signal: ctx.deps.signal,
  }));
  if (res.ok) return { ok: true };
  if (res.code === "cert" && res.serverCertSha256) ctx.deps.onCertWarning?.(ctx.target.id, res.serverCertSha256);
  return { ok: false, reason: res.reason, code: res.code };
}

type UploadResult = BridgeUploadResult | { ok: true } | { ok: false; reason: string };

type GroupRun = Pick<NetworkCtx, "plan" | "target" | "deps" | "creds" | "sessionKey" | "itemsById">
  & { tasks: PlannedTransfer[] };

/** One group = one icon for the Getty ESP API, one file for every other stock. */
function uploadGroup(run: GroupRun): Promise<UploadResult> {
  const { plan, target, tasks, deps, creds, sessionKey, itemsById } = run;
  const item = itemsById.get(tasks[0].itemId);
  if (target.protocol === "esp-https") {
    return uploadEspGroup({ tasks, missing: plan.skippedMissing.filter((m) => !m.targetId || m.targetId === target.id), root: deps.root, bridgeUrl: deps.bridgeUrl,
      target, creds, sessionKey, signal: deps.signal, uploadFn: deps.uploadFn, item, combine: plan.combineByTarget?.[target.id] ?? plan.combineTitleDescription });
  }
  return runSingleTask(tasks[0], { target, creds, sessionKey, itemsById, deps, combine: plan.combineByTarget?.[target.id] ?? plan.combineTitleDescription }, tasks[0].fileName);
}

function groupUploadTasks(target: StockFtpPreset, targetTasks: PlannedTransfer[]): PlannedTransfer[][] {
  return target.protocol === "esp-https" ? groupEspTasks(targetTasks) : targetTasks.map((task) => [task]);
}

/** One tracker per icon of a target, counting the files that icon should send. */
export function buildTrackers(plan: StockUploadPlan, targetTasks: readonly PlannedTransfer[]): Map<string, ItemTracker> {
  const map = new Map<string, ItemTracker>();
  for (const task of targetTasks) {
    const missingCount = plan.skippedMissing.filter((m) => m.itemId === task.itemId && (!m.targetId || m.targetId === task.targetId)).length;
    const prev = map.get(task.itemId) ?? { expected: 0, succeeded: [], missingCount, lastError: null };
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
  const trackers = buildTrackers(plan, tasks);
  const result = { ok: false as const, reason: "Local staging is not an upload. Select the Getty ESP API connection." };
  for (const task of tasks) recordTaskResult(task, result, { target, trackers, counters, deps });
  flushTargetStatuses(target.id, trackers);
}

/** The Getty ESP target: one icon (JPEG plus its EPS) per request. */
export async function runNetworkGroups(ctx: NetworkCtx): Promise<number> {
  const { plan, target, targetTasks, deps, counters, trackers, creds, sessionKey, itemsById } = ctx;
  let uploaded = 0;
  for (const tasks of groupUploadTasks(target, targetTasks)) {
    if (deps.signal.aborted) break;
    markUploadInFlight(tasks[0].itemId, target.id);
    const res = await uploadGroup({ plan, target, tasks, deps, creds, sessionKey, itemsById });
    if (!res.ok) reportNetworkCertificate(res, target, deps);
    else uploaded += 1;
    for (const task of tasks) recordTaskResult(task, res, { target, trackers, counters, deps });
  }
  return uploaded;
}

/** One file of one batch, with the name it travels under and the batch it belongs to. */
interface BatchFile { task: PlannedTransfer; fileName: string; batch: string }

/**
 * Every file the target sends, in the order its batches carry them. With Random
 * batches on the icons are drawn, mixed inside the batch and numbered 0001, 0002,
 * … across the whole run — and the run then uploads **in that numbered order**,
 * so the folder the site lists reads 0001, 0002, 0003 exactly as planned. With
 * the box off the list order and the real file names go out untouched.
 */
function batchFiles(ctx: NetworkCtx): BatchFile[] {
  const icons = groupEspTasks(ctx.targetTasks);
  const randomize = ctx.deps.gettyWebRandomBatches === true;
  const names = icons.map((tasks) => tasks[0]?.fileName ?? "");
  const batches = planIconBatches(icons.length, {
    maxIcons: ctx.deps.ftpMaxIcons, randomize, stable: randomize,
    rng: ctx.deps.gettyWebRandomFn, nameOf: (index) => names[index],
  });
  const files: BatchFile[] = [];
  let numbered = 0;
  batches.forEach((batch, position) => {
    const label = gettyWebBatchLabel({ index: position + 1, total: batches.length });
    for (const index of batch) {
      numbered += 1;
      for (const task of icons[index]) {
        files.push({ task, fileName: randomize ? stagedFileName(numbered, task.fileName) : task.fileName, batch: label });
      }
    }
  });
  return files;
}

/** One file, or nothing once the stock said that no other file can arrive (rf123.ts): each of the rest is then told why. */
async function sendUnlessStopped(entry: BatchFile, ctx: TaskCtx, stopped: string | null): Promise<{ res: FileResult; stopped: string | null }> {
  if (stopped !== null) return { res: { ok: false, reason: `not sent: ${stopped}` }, stopped };
  const res = await runSingleTask(entry.task, ctx, entry.fileName);
  const why = res.ok ? null : rf123StopReason(ctx.target, res);
  return { res: why === null ? res : { ok: false, reason: why }, stopped: why };
}

/**
 * The FTPS/SFTP target: one file per request, walked as 100-icon batches. The
 * shuffled name is only what the site receives — the row is still told the real
 * name, so a failure names the file the user knows.
 */
export async function runFileBatches(ctx: NetworkCtx): Promise<number> {
  const { target, deps, counters, trackers, creds, sessionKey, itemsById } = ctx;
  const taskCtx: TaskCtx = { target, creds, sessionKey, itemsById, deps, combine: ctx.plan.combineByTarget?.[target.id] ?? ctx.plan.combineTitleDescription };
  let uploaded = 0, stopped: string | null = null;
  for (const entry of batchFiles(ctx)) {
    if (deps.signal.aborted) break;
    markUploadInFlight(entry.task.itemId, target.id);
    const end = await sendUnlessStopped(entry, taskCtx, stopped);
    stopped = end.stopped;
    if (!end.res.ok) reportNetworkCertificate(end.res, target, deps);
    else uploaded += 1;
    recordTaskResult(entry.task, end.res, { target, trackers, counters, deps, batch: entry.batch });
  }
  return uploaded;
}
