// stockupload_real_icons.test.ts — the upload bar counts files; beside them it says how many real icons that is
// (user, 2026-12-30: "if it 2 files per icon, or 100 files but (50 icons) loading"). An icon counts once all its files
// of this stock are through.

import { afterEach, describe, expect, it, vi } from "vitest";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { ADOBE_STOCK_PRESET, GETTY_IMAGES_PRESET, SHUTTERSTOCK_PRESET } from "../src/lib/stockupload/presets";
import type { GettyWebProgress } from "../src/lib/stockupload/gettyprogress";
import type { ExportedItem, StockFtpPreset } from "../src/lib/stockupload/types";
import { itemCounter, plannedItems, settledItems } from "../src/stockupload/itemcount";
import { executeStockUploadBatch, type UploadProgressStep } from "../src/stockupload/runupload";
import { folderOf, packages, packageOf } from "./helpers/factoryitems";

const FORMATS = { raster: true, svg: false, eps: true, zip: false };
const planOf = (items: ExportedItem[], presets: StockFtpPreset[]) => buildStockUploadPlan({
  items, checkedIds: items.map((i) => i.id), presets, checkedTargets: presets.map((p) => p.id), formats: FORMATS, combineTitleDescription: false,
});

async function run(items: ExportedItem[], presets: StockFtpPreset[], more: object = {}): Promise<UploadProgressStep[]> {
  const steps: UploadProgressStep[] = [];
  await executeStockUploadBatch(planOf(items, presets), {
    root: folderOf(items), bridgeUrl: "http://127.0.0.1:1", signal: new AbortController().signal, loadCreds: async () => ({ username: "u", password: "p" }),
    onProgress: (step) => { steps.push(step); }, uploadFn: async () => ({ ok: true, bytes: 1 }) as never, closeSessionFn: async () => undefined, closeGettyWebFn: async () => undefined, ...more,
  });
  return steps;
}
const shown = (steps: readonly UploadProgressStep[]) => steps.map((s) => `${s.done}/${s.total} ${s.items?.done}/${s.items?.total} ${s.items?.name}`);

afterEach(() => { vi.restoreAllMocks(); });

describe("the real icons of an upload", () => {
  it("two files per icon: an icon is through with its last file", async () => {
    expect(shown(await run(packages("a", 3), [SHUTTERSTOCK_PRESET]))).toEqual(["1/6 0/3 icons", "2/6 1/3 icons", "3/6 1/3 icons", "4/6 2/3 icons", "5/6 2/3 icons", "6/6 3/3 icons"]);
  });

  it("several stocks: the files run on, the icons are those of the stock it is at, never each icon twice", async () => {
    expect(shown(await run(packages("a", 2), [SHUTTERSTOCK_PRESET, ADOBE_STOCK_PRESET]))).toEqual([
      "1/8 0/2 icons", "2/8 1/2 icons", "3/8 1/2 icons", "4/8 2/2 icons", "5/8 0/2 icons", "6/8 1/2 icons", "7/8 1/2 icons", "8/8 2/2 icons",
    ]);
  });

  it("Getty’s live count of files too, also when Getty is the second stock: the bar never falls back", async () => {
    const live = { batch: 1, files: 4, uploaded: 4, ready: 2, phase: "verifying" } as unknown as GettyWebProgress;
    const steps = await run(packages("a", 2), [SHUTTERSTOCK_PRESET, GETTY_IMAGES_PRESET], {
      gettyWebProgressFn: async () => live, finishGettyWebFn: async () => ({ ok: true }),
      gettyWebUploadFn: async () => { await new Promise((resolve) => { setTimeout(resolve, 60); }); return { ok: true, files: [] }; },
    });
    const done = steps.map((s) => s.done);
    expect(done).toEqual([...done].sort((a, b) => a - b));
    expect(steps.every((s) => s.items !== undefined && s.items.total === 2)).toBe(true);
  });

  it("names them as they are: icons, sheets, or both", () => {
    const nameOf = (items: ExportedItem[]) => plannedItems([planOf(items, [SHUTTERSTOCK_PRESET])]).name;
    expect([nameOf(packages("a", 2)), nameOf(packages("s", 2, { sheet: true })), nameOf([packageOf("a"), packageOf("s", { sheet: true })])]).toEqual(["icons", "sheets", "icons and sheets"]);
    expect(plannedItems([planOf(packages("a", 3), [SHUTTERSTOCK_PRESET, ADOBE_STOCK_PRESET])])).toEqual({ done: 0, total: 3, name: "icons" });
  });

  it("an icon with fewer files is counted by its own files", () => {
    const task = (itemId: string) => ({ itemId }) as never;
    const count = itemCounter([task("a"), task("a"), task("b"), task("c"), task("c")], "icons");
    expect([-1, 0, 1, 2, 3, 4, 5, 9].map((files) => count(files).done)).toEqual([0, 0, 0, 1, 2, 2, 3, 3]);
  });

  it("at the end: only an icon all of whose files arrived, at every stock", () => {
    const plan = planOf(packages("a", 3), [SHUTTERSTOCK_PRESET, ADOBE_STOCK_PRESET]);
    const arrived = plan.tasks.filter((t) => !(t.itemId === "a-1" && t.targetId === "adobe-stock" && t.format === "eps"));
    expect(settledItems(plan, arrived)).toEqual({ done: 2, total: 3, name: "icons" });
    expect(settledItems(plan, plan.tasks).done).toBe(3);
  });
});
