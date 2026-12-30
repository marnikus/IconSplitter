// uploadops.ts — starting an upload from the panel: the plan of the checked rows
// for the confirmation, the helper check, the run with its progress, and its
// saved history (moved out of panelops.ts, 2026-12-22). The upload factory
// (factoryrun.ts) runs its lines through the same parts.

import type { DirHandleLike } from "../lib/fs";
import { boundRootPathInfo } from "../lib/knownroots";
import { probeBridgeFtps } from "../lib/stockupload/bridgeclient";
import { gettyWebRequestBytes } from "../lib/stockupload/gettyweb";
import { probeBridgeGettyWeb } from "../lib/stockupload/gettywebclient";
import { isCreative } from "../lib/stockupload/creativemarket";
import { splitByDeleted, withSkippedDeleted } from "../lib/stockupload/deletedgate";
import { splitByMetadata, withSkippedNoMetadata } from "../lib/stockupload/metadatagate";
import { splitByName, withSkippedNotRenamed } from "../lib/stockupload/namegate";
import { applySubmittedUploadPolicy, buildStockUploadPlan, type PlannedTransfer, type StockUploadPlan } from "../lib/stockupload/plan";
import { rf123AfterRun } from "../lib/stockupload/rf123";
import type { ExportedItem, StockFtpPreset, StockPresetState } from "../lib/stockupload/types";
import { limitStockUploadPlan, uploadIsRandomized } from "../lib/stockupload/uploadlimit";
import type { RowBadgeState } from "../lib/upload/rowbadge";
import { log } from "../log/logstore";
import { creativeRefusal } from "./creativesettings";
import { plannedItems, settledItems, type ItemCount } from "./itemcount";
import { newUploadRunHistory, recordUploadTaskResult, saveUploadRunHistory, type UploadRunHistoryDrafts } from "./historyrecord";
import { readFtpCredentials } from "./keystore";
import type { StockModelAction, StockRefs, StockUploadModel } from "./model";
import { executeStockUploadBatch, type UploadBatchSummary, type UploadProgressStep } from "./runupload";
import { firstFor } from "./secondtrymarks";
import { summarizeUploadRun } from "./uploadsummary";

export interface OpsCtx {
  model: StockUploadModel;
  items: ExportedItem[];
  checked: string[];
  presetState: StockPresetState;
  rowBadges: RowBadgeState;
  r: StockRefs;
  dispatch: (a: StockModelAction) => void;
  say: (msg: string, err?: boolean) => void;
  runScan: (audible?: boolean) => void;
}

/** What the helper said about its Getty limits, or why the probe refused the run. */
interface HelperProbe { failure: string | null; gettyMaxBytes: number }

/**
 * Probes the loopback helper exactly for the protocols this run will use. The
 * Getty body cap travels with the answer: batches are sized to the helper that is
 * actually running, not to what this build assumes it can take.
 */
async function probeUploadHelpers(c: OpsCtx, targets: readonly StockFtpPreset[]): Promise<HelperProbe> {
  const probe = await probeBridgeFtps(c.model.prefs.bridgeUrl, globalThis.fetch, {
    requireSftp: targets.some((t) => t.protocol === "sftp"),
    requireEsp: targets.some((t) => t.protocol === "esp-https"),
  });
  if (!probe.ok) return { failure: probe.reason, gettyMaxBytes: gettyWebRequestBytes() };
  if (!targets.some((t) => t.protocol === "getty-web")) return { failure: null, gettyMaxBytes: gettyWebRequestBytes() };
  const gettyWeb = await probeBridgeGettyWeb(c.model.prefs.bridgeUrl, globalThis.fetch);
  if (!gettyWeb.ok) return { failure: gettyWeb.reason, gettyMaxBytes: gettyWebRequestBytes() };
  return { failure: null, gettyMaxBytes: gettyWebRequestBytes(gettyWeb.maxBytes) };
}

/** A stock reached over the network: it needs the helper and a sign-in. A local batch stock is answered by the runner itself. */
export const isNetworkStock = (stock: StockFtpPreset): boolean => stock.protocol !== "esp-batch";

/** Its user name and password are saved here; on Creative Market the user signs in by hand, in the robot's window. */
export const needsSavedSignIn = (stock: StockFtpPreset): boolean => isNetworkStock(stock) && !isCreative(stock);

/** The helper's Getty byte cap, or why the run may not start at all. */
export async function budgetFor(c: OpsCtx, stocks: readonly StockFtpPreset[]): Promise<{ failure: string | null; gettyMaxBytes?: number }> {
  const targets = stocks.filter(isNetworkStock);
  if (targets.length === 0) return { failure: null };
  const probe = await probeUploadHelpers(c, targets);
  return probe.failure !== null ? { failure: probe.failure } : { failure: null, gettyMaxBytes: probe.gettyMaxBytes };
}

export async function performConfirmUpload(
  c: OpsCtx, plan: StockUploadPlan, note: string, reuploadTargetIds: readonly string[],
): Promise<void> {
  const uploadPlan = applySubmittedUploadPolicy(plan, reuploadTargetIds);
  const root = c.r.root.current;
  if (root === null || uploadPlan.tasks.length === 0) return;
  const runId = crypto.randomUUID();
  const history = newUploadRunHistory(boundRootPathInfo(root).path);
  c.dispatch(startProgress(runId, uploadPlan.tasks.length, plannedItems([uploadPlan])));
  const budget = await budgetFor(c, uploadPlan.targets);
  if (budget.failure !== null) return abortStart(c, budget.failure);
  const controller = new AbortController();
  c.r.abort.current = controller;
  // A limit always draws at random (uploadlimit.ts), as Random batches does.
  const run = { runId, signal: controller.signal, gettyMaxBytes: budget.gettyMaxBytes, randomize: uploadIsRandomized(c.model.prefs) };
  const deps = depsFor(c, root, run, history);
  const summary = await executeStockUploadBatch(uploadPlan, deps);
  c.r.abort.current = null;
  saveUploadRunHistory(uploadPlan, history, { runId, cancelled: summary.cancelled }, note);
  const ended = summarizeUploadRun(summary, uploadPlan.targets.length);
  const next = uploadPlan.targets.map((t) => rf123AfterRun(t, history.byTarget.get(t.id)?.files.length ?? 0)).join("");
  const msg = { ...ended, text: ended.text + next };
  const items = settledItems(uploadPlan, [...history.byTarget.values()].flatMap((target) => target.files));
  const done = finishedProgress(uploadPlan, summary, msg.text, { runId, stopped: controller.signal.aborted, items });
  c.dispatch({ type: "patch", patch: { uploading: false, progress: done } });
  c.say(msg.text, msg.err);
}

/** A run that may not start says why and leaves no empty bar behind. */
export function abortStart(c: OpsCtx, reason: string): void {
  c.dispatch({ type: "patch", patch: { uploading: false, progress: null } });
  c.say(reason, true);
}

/** One run (or one line of a factory's run) as the batch runner is told about it. */
export interface RunSetup {
  runId: string;
  signal: AbortSignal;
  gettyMaxBytes?: number;
  /** Draw each 100-icon batch at random from what is left, and number the files. */
  randomize: boolean;
  /** Sent by ⏱ Auto upload: no window opens at the end. */
  quiet?: boolean;
  /** How a live step is shown when this run is only a part (factoryrun.ts); as it is by default. */
  shown?: (step: UploadProgressStep) => UploadProgressStep;
}

/** What the batch runner gets from the panel — one object, one place to read it. */
export function depsFor(c: OpsCtx, root: DirHandleLike, run: RunSetup, history: UploadRunHistoryDrafts) {
  const shown = run.shown ?? ((step: UploadProgressStep) => step);
  return {
    root,
    bridgeUrl: c.model.prefs.bridgeUrl,
    signal: run.signal, quiet: run.quiet,
    loadCreds: readFtpCredentials,
    // The batch bytes the running helper can take, so no request is sent blind.
    gettyWebMaxBytes: run.gettyMaxBytes,
    gettyWebRandomBatches: run.randomize,
    // Every live step carries the run id, so the bar's cue is one per run.
    onProgress: (progress: UploadProgressStep) => c.dispatch({ type: "patch", patch: { progress: { ...shown(progress), runId: run.runId } } }),
    logFn: log,
    onTaskResult: (task: PlannedTransfer, result: { ok: true } | { ok: false; reason: string }) =>
      recordUploadTaskResult(history, task, result),
    onCertWarning: (_id: string, sha256: string) => c.dispatch({ type: "patch", patch: { testStatus: { busy: false, ok: false, note: "Server certificate requires trust", certSha256: sha256 } } }),
  };
}

/** The bar appears at once, carrying the run id its completion cue is keyed by. `quiet` = an open window stays: nobody pressed anything. */
export function startProgress(runId: string, total: number, items: ItemCount, quiet = false) {
  return { type: "patch" as const, patch: { ...(quiet ? {} : { dialog: null }), uploading: true, progress: { runId, done: 0, total, items, label: "Preparing upload batch…" } } };
}

/**
 * The bar stays as the finished state (100%, ✕ to close) instead of vanishing or
 * sitting at 100% offering a Cancel that no longer does anything.
 */
function finishedProgress(
  plan: StockUploadPlan, summary: UploadBatchSummary, label: string, run: Pick<UploadProgressStep, "runId" | "stopped" | "items">,
): UploadProgressStep {
  return {
    // The bar counts files that really uploaded: a run where everything failed
    // must not paint "418 completed / 418 · 100 %" in green.
    done: summary.uploadedFiles, total: plan.tasks.length, label,
    complete: true, failed: summary.failedFiles, ...run,
  };
}

export function performStartUpload(c: OpsCtx): void {
  const open = c.model.uploading ? "An upload batch is already running" : creativeRefusal(c.presetState.presets.filter((p) => c.presetState.checkedTargets.includes(p.id)));
  if (open !== null) { c.say(open, true); return; }
  // A row with empty metadata is never sent: it is left out and named in the confirmation.
  // Nor a row whose files still carry the working name (2026-12-08): a stock gets the upload file name or nothing.
  // Nor a sheet that shows a deleted icon (2026-12-26).
  const whole = splitByDeleted(c.items, c.checked);
  const named = splitByName(c.items, whole.uploadable);
  const gate = splitByMetadata(c.items, named.uploadable);
  const planned = buildStockUploadPlan({
    items: c.items, checkedIds: gate.uploadable, presets: c.presetState.presets,
    checkedTargets: c.presetState.checkedTargets, formats: c.presetState.formats,
    combineTitleDescription: c.model.prefs.combineTitleDescription, targetOptions: c.presetState.targetOptions,
    submittedBadgeIdsByItem: c.rowBadges.assigned,
  });
  const full = withSkippedDeleted(withSkippedNotRenamed(withSkippedNoMetadata(planned, gate.skipped), named.skipped), whole.skipped);
  // "Limit": only N icons, drawn now so the confirmation shows the real run.
  const plan = limitStockUploadPlan(full, c.model.prefs.uploadLimit, Math.random, firstFor(...full.targets.map((t) => t.id)));
  if (plan.preflightErrors.length > 0) { c.say(plan.preflightErrors[0], true); return; }
  c.dispatch({ type: "patch", patch: { dialog: { kind: "confirmUpload", plan } } });
}
