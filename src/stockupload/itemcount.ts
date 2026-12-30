// itemcount.ts — how many real icons the files of an upload are (user, 2026-12-30: "100 files but 50 icons"): the bar
// counts files, and an icon mostly has two or three. An icon is through with its last file. Pure.

import { isSheetItem } from "../lib/stockupload/itemstyle";
import type { PlannedTransfer, StockUploadPlan } from "../lib/stockupload/plan";

export interface ItemCount { done: number; total: number; /** "icons", "sheets", or both. */ name: string }
type Task = Pick<PlannedTransfer, "itemId">;
type Sent = Pick<PlannedTransfer, "itemId"> & { targetId?: string };

/** How many files each one has. */
function sizesOf(tasks: readonly Task[]): Map<string, number> {
  const sizes = new Map<string, number>();
  for (const { itemId } of tasks) sizes.set(itemId, (sizes.get(itemId) ?? 0) + 1);
  return sizes;
}

function nameOf(plans: readonly StockUploadPlan[]): string {
  const rows = plans.flatMap((plan) => plan.selectedRows), sheets = rows.filter(isSheetItem).length;
  return sheets === 0 ? "icons" : sheets === rows.length ? "sheets" : "icons and sheets";
}

/** All that these plans send (the lines of a factory), before the first file goes. */
export function plannedItems(plans: readonly StockUploadPlan[]): ItemCount {
  return { done: 0, total: plans.reduce((n, plan) => n + sizesOf(plan.tasks).size, 0), name: nameOf(plans) };
}

/** Says for a number of settled files of ONE stock how many icons they are: the files of an icon go one after the other. */
export function itemCounter(tasks: readonly Task[], name: string): (files: number) => ItemCount {
  let files = 0;
  const ends = [...sizesOf(tasks).values()].map((size) => { files += size; return files; });
  return (settled) => ({ done: ends.filter((end) => end <= settled).length, total: ends.length, name });
}

/** At the end: the icons all of whose files arrived, at every stock they were meant for. */
export function settledItems(plan: StockUploadPlan, arrived: readonly Sent[]): ItemCount {
  const got = sizesOf(arrived), want = sizesOf(plan.tasks);
  return { ...plannedItems([plan]), done: [...want].filter(([id, files]) => (got.get(id) ?? 0) >= files).length };
}
