// exportprogress.ts — in-memory state for SVG builder artboard export progress.
// Publishes live completed / remaining ("left") counts and current artboard to
// ProcessProgressBar via builderExportSlot; never persists or duplicates undo.
import { processTotals, type ProcessStatus } from "../lib/processprogress";
import { createProcessSlot, publishProcess } from "../lib/processslot";

export interface BuilderExportProcess {
  readonly runId: string;
  readonly done: number;
  readonly total: number;
  readonly status: ProcessStatus;
  readonly current: string;
  readonly problems: readonly string[];
  readonly cancelling: boolean;
  /** "create" (2026-11-30): the folders of ＋ N Artboards; "database" (2026-12-25): 🗄 Save to DB — shown on the same bar. */
  readonly kind: "export" | "create" | "database";
}

export interface BuilderExportRun {
  readonly signal: AbortSignal;
  isCancelled(): boolean;
  startItem(name: string): void;
  advance(itemProblems: readonly string[]): void;
  finish(): void;
}

/** The builder's busy words while it saves to the database: the bar below says the rest. */
export const SAVING_TO_DB = "Saving artboards to the database";
export const builderExportSlot = createProcessSlot<BuilderExportProcess>();

let seq = 0;
let activeAbort: AbortController | null = null;

function initialState(runId: string, total: number, kind: BuilderExportProcess["kind"]): BuilderExportProcess {
  return {
    runId, kind,
    done: 0,
    total: Math.max(0, Math.floor(total)),
    status: "running",
    current: kind === "create" ? "Writing artboard folders…" : "Preparing SVG icons…",
    problems: [],
    cancelling: false,
  };
}

export function beginBuilderExport(total: number, kind: BuilderExportProcess["kind"] = "export"): BuilderExportRun {
  activeAbort?.abort();
  const controller = new AbortController();
  activeAbort = controller;
  seq += 1;
  let state = initialState(`builder-export-${seq}`, total, kind);
  publishProcess(builderExportSlot, state);
  const update = (patch: Partial<BuilderExportProcess>): void => {
    if (state.status !== "running" || builderExportSlot.value?.runId !== state.runId) return;
    state = { ...state, ...patch };
    publishProcess(builderExportSlot, state);
  };
  return {
    signal: controller.signal,
    isCancelled: () => controller.signal.aborted,
    startItem: (current) => update({ current }),
    advance: (itemProblems) => update({ done: Math.min(state.total, state.done + 1), problems: [...state.problems, ...itemProblems] }),
    finish: () => {
      if (activeAbort === controller) activeAbort = null;
      const status: ProcessStatus = controller.signal.aborted ? "cancelled" : state.problems.length > 0 ? "failed" : "completed";
      update({ status, cancelling: false });
    },
  };
}

export function cancelBuilderExport(): void {
  const cur = builderExportSlot.value;
  if (cur?.status === "running" && !cur.cancelling) {
    publishProcess(builderExportSlot, { ...cur, cancelling: true });
  }
  activeAbort?.abort();
}

export function dismissBuilderExport(): void {
  if (builderExportSlot.value?.status === "running") return;
  publishProcess(builderExportSlot, null);
}

export function resetBuilderExport(): void {
  activeAbort?.abort();
  activeAbort = null;
  publishProcess(builderExportSlot, null);
}

export function builderExportCopy(p: BuilderExportProcess): { title: string; detail: string; totals: ReturnType<typeof processTotals> } {
  const totals = processTotals({ done: p.done, total: p.total });
  if (p.kind === "create") return createCopy(p, totals);
  if (p.kind === "database") return databaseCopy(p, totals);
  if (p.status === "running") {
    return {
      title: p.cancelling ? "Stopping artboard export…" : `Exporting artboards · ${totals.left} left`,
      detail: p.current,
      totals,
    };
  }
  if (p.status === "cancelled") {
    return { title: "Artboard export cancelled", detail: `${totals.done} of ${totals.total} artboard(s) exported · ${totals.left} left`, totals };
  }
  if (p.status === "failed") {
    return { title: "Artboard export finished with problems", detail: p.problems.join(" · "), totals };
  }
  return { title: "Artboard export complete", detail: `${totals.done} artboard(s) exported into _artboard_sheets`, totals };
}

/** The bar's words for 🗄 Save to DB (2026-12-25). */
function databaseCopy(p: BuilderExportProcess, totals: ReturnType<typeof processTotals>): ReturnType<typeof builderExportCopy> {
  if (p.status === "running") return { title: p.cancelling ? "Stopping…" : `${SAVING_TO_DB} · ${totals.left} left`, detail: p.current, totals };
  if (p.status === "cancelled") return { title: "Saving to the database stopped", detail: `${totals.done} of ${totals.total} artboard(s) done · ${totals.left} left as they were`, totals };
  if (p.status === "failed") return { title: "Not every artboard was saved to the database", detail: p.problems.join(" · "), totals };
  return { title: "Artboards saved to the database", detail: `${totals.done} artboard(s) as SVG + EPS`, totals };
}

/** The bar's words while ＋ N Artboards writes the new artboards' folders (2026-11-30). */
function createCopy(p: BuilderExportProcess, totals: ReturnType<typeof processTotals>): ReturnType<typeof builderExportCopy> {
  if (p.status === "running") return { title: p.cancelling ? "Stopping…" : `Writing new artboard folders · ${totals.left} left`, detail: p.current, totals };
  if (p.status === "cancelled") return { title: "Artboard folders stopped", detail: `${totals.done} of ${totals.total} folder(s) written · the rest are made on first use`, totals };
  if (p.status === "failed") return { title: "Artboard folders written with problems", detail: p.problems.join(" · "), totals };
  return { title: "New artboards ready", detail: `${totals.done} artboard folder(s) written into _artboard_sheets`, totals };
}
