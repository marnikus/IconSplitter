// factorydraw.ts — which icons a factory's lines will send (2026-12-22,
// docs/current/sor/stock-upload-factory.md). First what this stock can still
// take (`stockPool`, once per stock): every listed package without the stock's
// badge, each with the reason it cannot go, if any — the same gates as Upload:
// renamed, accepted metadata, every wanted file. Then each line in order draws its
// count at random from the ones that can go and that no earlier line took, a second attempt before the others
// (`planFactory`). The window shows this plan and ▶ Run sends exactly it. Pure.

import { randomBatchOrder } from "../lib/randomorder";
import { showsDeletedIcon } from "../lib/stockupload/deletedgate";
import { hasUploadMetadata } from "../lib/stockupload/metadatagate";
import { isRenamedForUpload } from "../lib/stockupload/namegate";
import { FORMAT_ORDER } from "../lib/stockupload/filegate";
import { buildStockUploadPlan, type StockUploadPlan } from "../lib/stockupload/plan";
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
  /** Icons that go before the others: this stock called their upload unsuccessful (secondtrymarks.ts, 2026-12-30). */
  first?: ReadonlySet<string>;
  /** Icons it does not draw: nobody knows whether the stock has them already (creativeopen.ts, 2026-12-30). */
  leaveOut?: ReadonlySet<string>;
}

type Fate = "ready" | "notKnown" | "deletedIcon" | "notRenamed" | "noMetadata" | "noFile";

export interface StockPool {
  stock: StockFtpPreset;
  src: FactorySource;
  /** The listed packages that are not on this stock yet. */
  open: ExportedItem[];
  fate: ReadonlyMap<string, Fate>;
  /** The files this stock would miss, per package. */
  lacks: ReadonlyMap<string, readonly UploadFormatKey[]>;
  problem: string | null;
}

export interface LinePlan {
  line: FactoryLine;
  /** Icons this line can draw from: they can go, and no earlier line took them. */
  ready: number;
  /** Icons that match too, but an earlier line took them. */
  taken: number;
  /** Sheets that show a deleted icon (2026-12-26). */
  deletedIcon: number;
  /** The stock may have them already. */
  notKnown: number;
  notRenamed: number;
  noMetadata: number;
  /** Left out because a file is missing, and which ones. */
  noFile: number;
  lacks: UploadFormatKey[];
  /** Icons this line sends (≤ its count), and how many of them for a second attempt. */
  icons: number;
  again: number;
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

function fateOf(item: ExportedItem, sendable: ReadonlySet<string>, leaveOut?: ReadonlySet<string>): Fate {
  if (leaveOut?.has(item.id) === true) return "notKnown";
  if (showsDeletedIcon(item)) return "deletedIcon";
  if (!isRenamedForUpload(item)) return "notRenamed";
  if (!hasUploadMetadata(item)) return "noMetadata";
  return sendable.has(item.id) ? "ready" : "noFile";
}

function poolProblem(stock: StockFtpPreset, src: FactorySource, open: readonly ExportedItem[], plan: StockUploadPlan): string | null {
  if (src.items.length === 0) return "Nothing is listed yet — open a folder (or switch to 🗄 Database) first.";
  if (open.length === 0) return `Everything listed is already on ${stock.name}.`;
  return plan.targets.length === 0 || plan.selectedFormats.length === 0 ? plan.preflightErrors[0] : null;
}

/** A stock's badge = its own id, or a badge that already had its name (statusflush assigns that one). */
export const ownBadgeIds = (stock: StockFtpPreset, badges: RowBadgeState): ReadonlySet<string | undefined> =>
  new Set([stock.id, findNamedBadge(badges, stock.name, stock.id)?.id]);

/** What this stock can still take. */
export function stockPool(stock: StockFtpPreset, src: FactorySource): StockPool {
  const own = ownBadgeIds(stock, src.rowBadges);
  const open = src.items.filter((item) => !badgesOf(src.rowBadges, item.id).some((b) => own.has(b)));
  const plan = planFor(stock, open, src);
  const sendable = new Set(plan.tasks.map((t) => t.itemId));
  const lacks = new Map<string, UploadFormatKey[]>();
  for (const s of plan.skippedMissing) lacks.set(s.itemId, [...(lacks.get(s.itemId) ?? []), s.format]);
  return { stock, src, open, lacks, fate: new Map(open.map((i) => [i.id, fateOf(i, sendable, src.leaveOut)])), problem: poolProblem(stock, src, open, plan) };
}

function planLine(line: FactoryLine, pool: StockPool, taken: Set<string>, rng: () => number): LinePlan {
  const found = pool.open.filter((i) => matchesStockFilter(i, line.filter, pool.src.rowBadges));
  const of = (fate: Fate) => found.filter((i) => pool.fate.get(i.id) === fate);
  const ready = of("ready"), noFile = of("noFile");
  const free = ready.filter((i) => !taken.has(i.id)), isAgain = (i: ExportedItem) => pool.src.first?.has(i.id) === true;
  const mixed = randomBatchOrder(free.length, rng).map((k) => free[k]);
  const drawn = [...mixed.filter(isAgain), ...mixed.filter((i) => !isAgain(i))].slice(0, Math.max(0, line.count));
  for (const item of drawn) taken.add(item.id);
  return {
    line, ready: free.length, taken: ready.length - free.length, icons: drawn.length, again: drawn.filter(isAgain).length,
    notKnown: of("notKnown").length, deletedIcon: of("deletedIcon").length, notRenamed: of("notRenamed").length, noMetadata: of("noMetadata").length,
    noFile: noFile.length, lacks: FORMAT_ORDER.filter((f) => noFile.some((i) => pool.lacks.get(i.id)?.includes(f))),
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
