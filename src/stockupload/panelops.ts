// panelops.ts — folder pick/rescan, metadata accept/copy, and FTPS batch runner ops.

import { useMemo, useRef } from "react";
import { locateFolder } from "../ui/locate";
import { boundRootPathInfo } from "../lib/knownroots";
import { newUploadRunHistory, recordUploadTaskResult, saveUploadRunHistory, type UploadRunHistoryDrafts } from "./historyrecord";
import type { DirHandleLike } from "../lib/fs";
import { probeBridgeFtps } from "../lib/stockupload/bridgeclient";
import { probeBridgeGettyWeb } from "../lib/stockupload/gettywebclient";
import { buildGettyEspCsv } from "../lib/stockupload/gettycsv";
import { gettyWebRequestBytes } from "../lib/stockupload/gettyweb";
import { applySubmittedUploadPolicy, buildStockUploadPlan, type PlannedTransfer, type StockUploadPlan } from "../lib/stockupload/plan";
import { splitByMetadata, withSkippedNoMetadata } from "../lib/stockupload/metadatagate";
import { splitByName, withSkippedNotRenamed } from "../lib/stockupload/namegate";
import { limitStockUploadPlan, uploadIsRandomized } from "../lib/stockupload/uploadlimit";
import type { ExportedItem, StockFtpPreset, StockPresetState } from "../lib/stockupload/types";
import type { IconMetadata } from "../lib/upload/meta";
import type { RowBadgeState } from "../lib/upload/rowbadge";
import { pickFolderFor } from "../ui/pickroot";
import { retryCapture } from "../ui/rootcapture";
import { readFtpCredentials } from "./keystore";
import { saveExportedMetadata } from "./metaembed";
import type { StockModelAction, StockRefs, StockUploadModel } from "./model";
import type { StockUploadPrefs } from "./prefsstore";
import { ALL_STOCK_FILTER, initialMetaDraft, type StockListFilter, type StockMetaDraft, type StockUploadSort } from "./rowlist";
import { log } from "../log/logstore";
import { executeStockUploadBatch, type UploadBatchSummary, type UploadProgressStep } from "./runupload";
import { rememberTabRoot, rescanTabRoot } from "../state/tabroot";
import { isPackageRoot } from "../library/packageroot";
import { libraryMode, workFromFolder } from "../state/librarymode";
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

export interface StockPanelOps {
  chooseRoot: () => void;
  rescan: () => void;
  openLocation: (id: string) => void;
  setPrefs: (patch: Partial<StockUploadPrefs>) => void;
  setFilter: (patch: Partial<StockListFilter>) => void;
  setSort: (sort: StockUploadSort) => void;
  clearFilters: () => void;
  openRowBadges: () => void;
  openUploadHistory: () => void;
  openRejectedUploads: () => void;
  closeDialog: () => void;
  metaDraftOf: (item: ExportedItem) => StockMetaDraft;
  editMeta: (item: ExportedItem, patch: Partial<IconMetadata>) => void;
  acceptMeta: (item: ExportedItem) => void;
  copyMeta: (item: ExportedItem, field: "title" | "description" | "tags") => void;
  startUploadFlow: () => void;
  confirmUpload: (note: string, reuploadTargetIds: readonly string[]) => void;
  cancelUpload: () => void;
  /** Closes a finished (or cancelled) bar there is nothing left to watch. */
  dismissProgress: () => void;
  downloadGettyCsv: () => void;
}

async function performChooseRoot(c: OpsCtx): Promise<void> {
  const picked = await pickFolderFor((h) => {
    const fromDatabase = libraryMode() === "database";
    c.r.root.current = h;
    c.r.scan.scanKey.current = null;
    c.dispatch({ type: "patch", patch: { rootName: h.name, ...(fromDatabase ? { discovery: null } : {}) } }); // the database's list is not this folder's
    void rememberTabRoot("stock", h);
    workFromFolder(h.name); // after the root is set: the mode change must find the picked folder, not restore an earlier one
  });
  if (!picked) { c.say("Folder picking needs Chrome or Edge — or was cancelled", true); return; }
  c.runScan(true);
}

async function performAcceptMeta(c: OpsCtx, item: ExportedItem): Promise<void> {
  const root = c.r.root.current;
  if (!root) { c.say("Open a folder first", true); return; }
  const cur = c.model.drafts[item.id] ?? initialMetaDraft(item);
  const res = await saveExportedMetadata(root, item, cur.metadata);
  if (!res.ok) {
    c.dispatch({ type: "draft", id: item.id, draft: { ...cur, state: "invalid", validation: res.validation, detail: res.reason } });
    c.say(res.reason, true);
    return;
  }
  c.dispatch({ type: "replace-item", item: res.item });
  const detail = "Saved & embedded into export/ files";
  c.dispatch({ type: "draft", id: item.id, draft: { metadata: res.metadata, edited: false, state: "accepted", validation: res.validation, detail } });
  c.say(`Metadata embedded into ${item.stem}`);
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

/** The helper's Getty byte cap, or why the run may not start at all. */
async function budgetFor(c: OpsCtx, targets: readonly StockFtpPreset[]): Promise<{ failure: string | null; gettyMaxBytes?: number }> {
  if (targets.length === 0) return { failure: null };
  const probe = await probeUploadHelpers(c, targets);
  return probe.failure !== null ? { failure: probe.failure } : { failure: null, gettyMaxBytes: probe.gettyMaxBytes };
}

async function performConfirmUpload(
  c: OpsCtx, plan: StockUploadPlan, note: string, reuploadTargetIds: readonly string[],
): Promise<void> {
  const uploadPlan = applySubmittedUploadPolicy(plan, reuploadTargetIds);
  const root = c.r.root.current;
  if (root === null || uploadPlan.tasks.length === 0) return;
  const runId = crypto.randomUUID();
  const history = newUploadRunHistory(boundRootPathInfo(root).path);
  c.dispatch(startProgress(runId, uploadPlan.tasks.length));
  const budget = await budgetFor(c, uploadPlan.targets.filter((t) => t.protocol !== "esp-batch"));
  if (budget.failure !== null) return abortStart(c, budget.failure);
  const controller = new AbortController();
  c.r.abort.current = controller;
  const deps = depsFor(c, root, { runId, signal: controller.signal, gettyMaxBytes: budget.gettyMaxBytes }, history);
  const summary = await executeStockUploadBatch(uploadPlan, deps);
  c.r.abort.current = null;
  saveUploadRunHistory(uploadPlan, history, { runId, cancelled: summary.cancelled }, note);
  const msg = summarizeUploadRun(summary, uploadPlan.targets.length);
  const done = finishedProgress(uploadPlan, summary, msg.text, { runId, stopped: controller.signal.aborted });
  c.dispatch({ type: "patch", patch: { uploading: false, progress: done } });
  c.say(msg.text, msg.err);
}

/** A run that may not start says why and leaves no empty bar behind. */
function abortStart(c: OpsCtx, reason: string): void {
  c.dispatch({ type: "patch", patch: { uploading: false, progress: null } });
  c.say(reason, true);
}

/** What the batch runner gets from the panel — one object, one place to read it. */
function depsFor(
  c: OpsCtx, root: DirHandleLike, run: { runId: string; signal: AbortSignal; gettyMaxBytes?: number },
  history: UploadRunHistoryDrafts,
) {
  return {
    root,
    bridgeUrl: c.model.prefs.bridgeUrl,
    signal: run.signal,
    loadCreds: readFtpCredentials,
    // The batch bytes the running helper can take, so no request is sent blind.
    gettyWebMaxBytes: run.gettyMaxBytes,
    // Random batch selection: each 100-icon batch is a random draw from what is left.
    // A limit always draws at random (uploadlimit.ts), as Random batches does.
    gettyWebRandomBatches: uploadIsRandomized(c.model.prefs),
    // Every live step carries the run id, so the bar's cue is one per run.
    onProgress: (progress: UploadProgressStep) => c.dispatch({ type: "patch", patch: { progress: { ...progress, runId: run.runId } } }),
    logFn: log,
    onTaskResult: (task: PlannedTransfer, result: { ok: true } | { ok: false; reason: string }) =>
      recordUploadTaskResult(history, task, result),
    onCertWarning: (_id: string, sha256: string) => c.dispatch({ type: "patch", patch: { testStatus: { busy: false, ok: false, note: "Server certificate requires trust", certSha256: sha256 } } }),
  };
}

/** The bar appears at once, carrying the run id its completion cue is keyed by. */
function startProgress(runId: string, total: number) {
  return { type: "patch" as const, patch: { dialog: null, uploading: true, progress: { runId, done: 0, total, label: "Preparing upload batch…" } } };
}

/**
 * The bar stays as the finished state (100%, ✕ to close) instead of vanishing or
 * sitting at 100% offering a Cancel that no longer does anything.
 */
function finishedProgress(
  plan: StockUploadPlan, summary: UploadBatchSummary, label: string, run: Pick<UploadProgressStep, "runId" | "stopped">,
): UploadProgressStep {
  return {
    // The bar counts files that really uploaded: a run where everything failed
    // must not paint "418 completed / 418 · 100 %" in green.
    done: summary.uploadedFiles, total: plan.tasks.length, label,
    complete: true, failed: summary.failedFiles, ...run,
  };
}

function performStartUpload(c: OpsCtx): void {
  if (c.model.uploading) { c.say("An upload batch is already running", true); return; }
  // A row with empty metadata is never sent: it is left out and named in the confirmation.
  // Nor a row whose files still carry the working name (2026-12-08): a stock gets the upload file name or nothing.
  const named = splitByName(c.items, c.checked);
  const gate = splitByMetadata(c.items, named.uploadable);
  const planned = buildStockUploadPlan({
    items: c.items, checkedIds: gate.uploadable, presets: c.presetState.presets,
    checkedTargets: c.presetState.checkedTargets, formats: c.presetState.formats,
    combineTitleDescription: c.model.prefs.combineTitleDescription, targetOptions: c.presetState.targetOptions,
    submittedBadgeIdsByItem: c.rowBadges.assigned,
  });
  const full = withSkippedNotRenamed(withSkippedNoMetadata(planned, gate.skipped), named.skipped);
  // "Limit": only N icons, drawn now so the confirmation shows the real run.
  const plan = limitStockUploadPlan(full, c.model.prefs.uploadLimit);
  if (plan.preflightErrors.length > 0) { c.say(plan.preflightErrors[0], true); return; }
  c.dispatch({ type: "patch", patch: { dialog: { kind: "confirmUpload", plan } } });
}

function triggerGettyCsvDownload(c: OpsCtx): void {
  const checkedSet = new Set(c.checked);
  const rows = checkedSet.size > 0 ? c.items.filter((it) => checkedSet.has(it.id)) : c.items;
  if (rows.length === 0) { c.say("Open a folder with exported items first", true); return; }
  const csv = buildGettyEspCsv(rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "getty-esp-metadata.csv";
  a.click();
  URL.revokeObjectURL(url);
  c.say(`Exported Getty ESP CSV for ${rows.length} item(s)`);
}

function editMetaDraft(c: OpsCtx, item: ExportedItem, patch: Partial<IconMetadata>): void {
  const prev = c.model.drafts[item.id] ?? initialMetaDraft(item);
  c.dispatch({ type: "draft", id: item.id, draft: { ...prev, metadata: { ...prev.metadata, ...patch }, edited: true } });
}

function copyMetaField(c: OpsCtx, item: ExportedItem, field: "title" | "description" | "tags"): void {
  const m = (c.model.drafts[item.id] ?? initialMetaDraft(item)).metadata;
  const text = field === "title" ? m.title : field === "description" ? m.description : m.tags.join(", ");
  void navigator.clipboard.writeText(text)
    .then(() => c.say(`Copied ${field}`))
    .catch(() => c.say("Clipboard blocked — copy text manually", true));
}

function buildMetaAndUploadOps(ref: { current: OpsCtx }): Pick<
  StockPanelOps,
  "metaDraftOf" | "editMeta" | "acceptMeta" | "copyMeta" | "startUploadFlow" | "confirmUpload"
  | "cancelUpload" | "dismissProgress" | "downloadGettyCsv"
> {
  return {
    metaDraftOf: (item) => ref.current.model.drafts[item.id] ?? initialMetaDraft(item),
    editMeta: (item, patch) => editMetaDraft(ref.current, item, patch),
    acceptMeta: (item) => { void performAcceptMeta(ref.current, item); },
    copyMeta: (item, field) => copyMetaField(ref.current, item, field),
    startUploadFlow: () => performStartUpload(ref.current),
    confirmUpload: (note, reuploadTargetIds) => {
      const d = ref.current.model.dialog;
      if (d?.kind === "confirmUpload") void performConfirmUpload(ref.current, d.plan, note, reuploadTargetIds);
    },
    cancelUpload: () => {
      ref.current.r.abort.current?.abort();
      ref.current.say("Cancelling upload — completed files stay on server");
    },
    dismissProgress: () => ref.current.dispatch({ type: "patch", patch: { progress: null } }),
    downloadGettyCsv: () => triggerGettyCsvDownload(ref.current),
  };
}

export function useStockPanelOps(ctx: OpsCtx): StockPanelOps {
  const ref = useRef(ctx);
  ref.current = ctx;
  return useMemo(() => ({
    chooseRoot: () => { void performChooseRoot(ref.current); },
    rescan: () => {
      const c = ref.current;
      if (isPackageRoot(c.r.root.current)) { c.r.scan.scanKey.current = null; c.runScan(true); return; } // the database has no folder path to find
      void retryCapture(c.r.root.current).then((cap) => { if (cap) c.say(cap); }).catch(() => undefined);
      // the click is the one moment the browser may be asked to re-open a restored folder
      void rescanTabRoot(c.r.root.current, c.say, () => { c.r.scan.scanKey.current = null; c.runScan(true); });
    },
    openLocation: (id) => {
      const item = ref.current.items.find((it) => it.id === id);
      if (!item) return;
      const first = item.files.raster?.relPath ?? item.files.svg?.relPath ?? item.files.eps?.relPath ?? item.recordPath;
      void locateFolder(ref.current.r.root.current, first, ref.current.say);
    },
    setPrefs: (patch) => ref.current.dispatch({ type: "prefs", patch }),
    setFilter: (patch) => ref.current.dispatch({ type: "filter", patch }),
    setSort: (sort) => ref.current.dispatch({ type: "patch", patch: { sort } }),
    clearFilters: () => ref.current.dispatch({ type: "patch", patch: { filter: ALL_STOCK_FILTER } }),
    openRowBadges: () => ref.current.dispatch({ type: "patch", patch: { dialog: { kind: "rowBadges" } } }),
    openUploadHistory: () => ref.current.dispatch({ type: "patch", patch: { dialog: { kind: "uploadHistory" } } }),
    openRejectedUploads: () => ref.current.dispatch({ type: "patch", patch: { dialog: { kind: "rejectedUploads" } } }),
    closeDialog: () => ref.current.dispatch({ type: "patch", patch: { dialog: null } }),
    ...buildMetaAndUploadOps(ref),
  }), []);
}
