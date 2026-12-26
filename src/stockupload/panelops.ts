// panelops.ts — folder pick/rescan, metadata accept/copy, list view and dialogs; the upload run itself: uploadops.ts.

import { useMemo, useRef } from "react";
import { locateFolder } from "../ui/locate";
import { buildGettyEspCsv } from "../lib/stockupload/gettycsv";
import type { ExportedItem } from "../lib/stockupload/types";
import type { IconMetadata } from "../lib/upload/meta";
import { pickFolderFor } from "../ui/pickroot";
import { retryCapture } from "../ui/rootcapture";
import { saveExportedMetadata } from "./metaembed";
import type { AutoStockId } from "./automodel";
import type { StockDialog } from "./model";
import type { StockUploadPrefs } from "./prefsstore";
import { ALL_STOCK_FILTER, initialMetaDraft, type StockListFilter, type StockMetaDraft, type StockUploadSort } from "./rowlist";
import { rememberTabRoot, rescanTabRoot } from "../state/tabroot";
import { isPackageRoot } from "../library/packageroot";
import { libraryMode, workFromFolder } from "../state/librarymode";
import type { FactoryPlan } from "./factorydraw";
import type { UploadFactory } from "./factorymodel";
import { runFactory, type FactoryEnd } from "./factoryrun";
import { performConfirmUpload, performStartUpload, type OpsCtx } from "./uploadops";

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
  /** 🏭 Factory (2026-12-22): the window, and one press on ▶ Run in it — the shown plan is what is sent. */
  openFactories: () => void;
  runFactory: (factory: UploadFactory, plan: FactoryPlan) => void;
  /** ✔ Adobe submit (2026-12-22): the window that starts the Adobe Stock run. */
  openAdobeSubmit: () => void;
  /** ✔ Shutterstock submit (2026-12-23): the window that starts the Shutterstock run. */
  openShutterSubmit: () => void;
  /** ✔ 123RF submit (2026-12-26): the window that starts the 123RF run. */
  openRf123Submit: () => void;
  openDeclined: () => void;
  /** ⏱ Auto upload (2026-12-23): its window, and the factory run it starts by itself. */
  /** ⏱ Auto upload, with this stock's settings shown. */
  openAuto: (stock?: AutoStockId) => void;
  autoUpload: (factory: UploadFactory, plan: FactoryPlan) => Promise<FactoryEnd>;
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

/** The tab's windows: which one is open, and what 🏭 Factory starts. */
function buildWindowOps(ref: { current: OpsCtx }): Pick<
  StockPanelOps, "openRowBadges" | "openUploadHistory" | "openRejectedUploads" | "openFactories" | "openAdobeSubmit" | "openShutterSubmit" | "openRf123Submit" | "openDeclined" | "openAuto" | "closeDialog" | "runFactory" | "autoUpload"
> {
  const show = (dialog: StockDialog) => () => ref.current.dispatch({ type: "patch", patch: { dialog } });
  return {
    openRowBadges: show({ kind: "rowBadges" }), openUploadHistory: show({ kind: "uploadHistory" }),
    openRejectedUploads: show({ kind: "rejectedUploads" }), openFactories: show({ kind: "factory" }),
    openAdobeSubmit: show({ kind: "adobe" }), openShutterSubmit: show({ kind: "shutterstock" }), openRf123Submit: show({ kind: "rf123" }), openDeclined: show({ kind: "declined" }), closeDialog: show(null),
    openAuto: (stock) => show({ kind: "auto", stock })(),
    runFactory: (factory, plan) => { void runFactory(ref.current, factory, plan); },
    autoUpload: (factory, plan) => runFactory(ref.current, factory, plan, true),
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
    ...buildWindowOps(ref),
    ...buildMetaAndUploadOps(ref),
  }), []);
}
