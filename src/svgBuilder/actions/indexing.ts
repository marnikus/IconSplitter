// actions/indexing.ts — "Icons indexing": one run at a time over every approved
// icon in the scanned root; progress in `model.indexing`, cancellable between
// icons, honest result line (indexed / skipped / failed / cancelled).
import { indexDocument } from "../../lib/iconIndex/record";
import { putIconIndex } from "../../lib/library/iconhistory";
import { loadBridgeConfig } from "../../upload/configstore";
import { writeIconIndex } from "../indexer/indexstore";
import { runIndexing, type IndexJob, type IndexProgress } from "../indexer/runIndexing";
import { indexRuntime } from "../indexer/runtime";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";

type IndexingActions = Pick<BuilderActions, "startIndexing" | "cancelIndexing">;

export function indexingActions(get: () => BuilderActionContext): IndexingActions {
  let controller: AbortController | null = null;
  return {
    startIndexing: () => {
      if (controller !== null) return;
      controller = new AbortController();
      void run(get, controller.signal).finally(() => { controller = null; });
    },
    cancelIndexing: () => controller?.abort(),
  };
}

/** Where an icon's index is kept: in the database on 🗄 Database (2026-12-28), else beside its SVG in the open folder. */
function keeperOf(ctx: BuilderActionContext): IndexJob["save"] | null {
  const root = ctx.model.root;
  if (ctx.model.libraryRepo === null) return root === null ? null : (record) => writeIconIndex(root, record);
  return async (record) => {
    const out = await putIconIndex(record.id, indexDocument(record), loadBridgeConfig().url);
    if (!out.ok || out.value.saved === 0) throw new Error(out.ok ? "the database does not have this icon any more" : out.reason);
  };
}

async function run(get: () => BuilderActionContext, signal: AbortSignal): Promise<void> {
  const ctx = get();
  const save = keeperOf(ctx), repo = ctx.repository;
  if (save === null || repo === null || ctx.assets.length === 0) return ctx.say("There are no approved icons to index yet", true);
  ctx.dispatch({ indexing: { phase: "models", done: 0, total: 0, failed: 0, model: null } });
  try {
    const out = await runIndexing({ save, assets: ctx.assets, index: ctx.index, readSvg: (id) => repo.readSvg(id), signal,
      onProgress: (p: IndexProgress) => get().dispatch({ indexing: p }) }, indexRuntime());
    const discovery = get().model.discovery;
    if (discovery !== null) get().dispatch({ discovery: { ...discovery, index: out.index } });
    get().say(summary(out), out.failed > 0);
  } catch (error) {
    get().say(`Icons indexing failed — ${error instanceof Error ? error.message : "unknown error"}`, true);
  } finally {
    get().dispatch({ indexing: null });
  }
}

function summary(o: { indexed: number; skipped: number; failed: number; cancelled: boolean }): string {
  const head = o.cancelled ? "Icons indexing cancelled" : "Icons indexing done";
  return `${head} — ${o.indexed} indexed · ${o.skipped} already up to date${o.failed > 0 ? ` · ${o.failed} failed` : ""}`;
}
