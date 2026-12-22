// factorydraw.ts — which icons a factory's lines will send (2026-12-22,
// docs/current/sor/stock-upload-factory.md). First what this stock can still
// take (`stockPool`, once per stock): every listed package without the stock's
// badge, each with the reason it cannot go, if any — the same gates as Upload:
// renamed, accepted metadata, a wanted file. Then each line in order draws its
// count at random from the ones that can go and that no earlier line took
// (`planFactory`). The window shows this plan and ▶ Run sends exactly it. Pure.

import { randomBatchOrder } from "../lib/randomorder";
import { hasUploadMetadata } from "../lib/stockupload/metadatagate";
import { isRenamedForUpload } from "../lib/stockupload/namegate";
import { buildStockUploadPlan, FORMAT_ORDER, type StockUploadPlan } from "../lib/stockupload/plan";
import type { ExportedItem, StockFtpPreset, StockPresetState, UploadFormatKey } from "../lib/stockupload/types";
import { badgesOf, findNamedBadge, type RowBadgeState } from "../lib/upload/rowbadge";
import type { FactoryLine, UploadFactory } from "./factorymodel";
import { matchesStockFilter } from "./rowlist";

export interface FactorySource {
  items: readonly ExportedItem[];
  presetState: StockPresetState;
  rowBadges: RowBadgeState;
  /** The tab's "Title + description" for a stock without its own choice. */
  combine: boolean;
}

type Fate = "ready" | "notRenamed" | "noMetadata" | "noFile";

export interface StockPool {
  stock: StockFtpPreset;
  src: FactorySource;
  /** The listed packages that are not on this stock yet. */
  open: ExportedItem[];
  fate: ReadonlyMap<string, Fate>;
  problem: string | null;
}

export interface LinePlan {
  line: FactoryLine;
  /** Icons this line can draw from: they can go, and no earlier line took them. */
  ready: number;
  /** Icons that match too, but an earlier line took them. */
  taken: number;
  notRenamed: number;
  noMetadata: number;
  noFile: number;
  /** Icons this line sends (≤ its count). */
  icons: number;
  plan: StockUploadPlan;
}

export interface FactoryPlan {
  stock: StockFtpPreset;
  lines: LinePlan[];
  icons: number;
  files: number;
  bytes: number;
  formats: UploadFormatKey[];
  warnings: string[];
  /** Why nothing can be sent; null = it can run. */
  problem: string | null;
}

/** The upload plan of these packages for this one stock, in the given order. */
function planFor(stock: StockFtpPreset, items: readonly ExportedItem[], src: FactorySource): StockUploadPlan {
  return buildStockUploadPlan({
    items, checkedIds: items.map((i) => i.id), presets: [stock], checkedTargets: [stock.id],
    formats: src.presetState.formats, combineTitleDescription: src.combine, targetOptions: src.presetState.targetOptions,
  });
}

function fateOf(item: ExportedItem, sendable: ReadonlySet<string>): Fate {
  if (!isRenamedForUpload(item)) return "notRenamed";
  if (!hasUploadMetadata(item)) return "noMetadata";
  return sendable.has(item.id) ? "ready" : "noFile";
}

function poolProblem(stock: StockFtpPreset, src: FactorySource, open: readonly ExportedItem[], plan: StockUploadPlan): string | null {
  if (src.items.length === 0) return "Nothing is listed yet — open a folder (or switch to 🗄 Database) first.";
  if (open.length === 0) return `Everything listed is already on ${stock.name}.`;
  return plan.targets.length === 0 || plan.selectedFormats.length === 0 ? plan.preflightErrors[0] : null;
}

/** What this stock can still take. Its badge = its own id, or a badge that already had its name (statusflush assigns that one). */
export function stockPool(stock: StockFtpPreset, src: FactorySource): StockPool {
  const own = new Set([stock.id, findNamedBadge(src.rowBadges, stock.name, stock.id)?.id]);
  const open = src.items.filter((item) => !badgesOf(src.rowBadges, item.id).some((b) => own.has(b)));
  const plan = planFor(stock, open, src);
  const sendable = new Set(plan.tasks.map((t) => t.itemId));
  return { stock, src, open, fate: new Map(open.map((i) => [i.id, fateOf(i, sendable)])), problem: poolProblem(stock, src, open, plan) };
}

function planLine(line: FactoryLine, pool: StockPool, taken: Set<string>, rng: () => number): LinePlan {
  const found = pool.open.filter((i) => matchesStockFilter(i, line.filter, pool.src.rowBadges));
  const count = (fate: Fate) => found.filter((i) => pool.fate.get(i.id) === fate).length;
  const ready = found.filter((i) => pool.fate.get(i.id) === "ready");
  const free = ready.filter((i) => !taken.has(i.id));
  const drawn = randomBatchOrder(free.length, rng).slice(0, Math.max(0, line.count)).map((k) => free[k]);
  for (const item of drawn) taken.add(item.id);
  return {
    line, ready: free.length, taken: ready.length - free.length, icons: drawn.length,
    notRenamed: count("notRenamed"), noMetadata: count("noMetadata"), noFile: count("noFile"),
    plan: planFor(pool.stock, drawn, pool.src),
  };
}

export function planFactory(factory: Pick<UploadFactory, "lines">, pool: StockPool, rng: () => number = Math.random): FactoryPlan {
  const taken = new Set<string>();
  const lines = factory.lines.map((line) => planLine(line, pool, taken, rng));
  const tasks = lines.flatMap((l) => l.plan.tasks);
  const sent = lines.filter((l) => l.icons > 0);
  return {
    stock: pool.stock, lines, icons: taken.size, files: tasks.length,
    bytes: tasks.reduce((sum, t) => sum + t.estimatedBytes, 0),
    formats: FORMAT_ORDER.filter((f) => tasks.some((t) => t.format === f)),
    warnings: [...new Set(sent.flatMap((l) => l.plan.warnings))],
    problem: pool.problem ?? (taken.size === 0 ? "No line has an icon that can be sent now." : null),
  };
}
