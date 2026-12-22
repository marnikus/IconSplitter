// @vitest-environment happy-dom
// stockupload_factory_ui.test.tsx — the 🏭 Factory window (2026-12-22, user: "add new factory pop up btn that open popup
// win where the user define this factory lines and save it with name. it should be editable and can save it for each
// stock separately"; docs/current/sor/stock-upload-factory.md): make one, see what each line would send, run, edit, copy
// to another stock, remove and undo.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_STOCK_STATE } from "../src/lib/stockupload/presets";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { resetAppStore } from "../src/state/appstore";
import type { FactoryPlan } from "../src/stockupload/factorydraw";
import { factoriesOf, type UploadFactory } from "../src/stockupload/factorymodel";
import { getStockFactories, resetStockFactories } from "../src/stockupload/factorystore";
import { DEFAULT_STOCK_PREFS } from "../src/stockupload/prefsstore";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import StockFactoryDialog from "../src/stockupload/StockFactoryDialog";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";
import HistoryBar from "../src/ui/HistoryBar";
import { badgesOn, packages } from "./helpers/factoryitems";
import { pickOnly } from "./helpers/multiselect";
import { settle } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let ui: Root;
let helper: "ok" | "down" = "ok";
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => { const el = q(id); if (el === null) throw new Error(`no ${id}`); await act(async () => { el.click(); }); await settle(0); };
async function type(id: string, value: string): Promise<void> {
  const el = q(id) as HTMLInputElement | HTMLSelectElement;
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  if (el instanceof HTMLInputElement && el.type === "number") await act(async () => { el.focus(); el.blur(); el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
  await settle(0);
}
const saved = (stock = "adobe-stock") => factoriesOf(getStockFactories(), stock);

const ITEMS = [...packages("line", 30), ...packages("wiggle", 20, { style: "colored_wiggle" }), ...packages("sheet", 12, { sheet: true }), ...packages("raw", 4, { renamed: false })];
const runFactory = vi.fn<(f: UploadFactory, p: FactoryPlan) => void>();
const closeDialog = vi.fn();

function api(over: { uploading?: boolean; assigned?: Record<string, string[]> } = {}): StockUploadApi {
  return {
    items: ITEMS, presetState: { ...DEFAULT_STOCK_STATE, checkedTargets: ["adobe-stock"] }, rowBadges: badgesOn(over.assigned ?? {}),
    model: { prefs: DEFAULT_STOCK_PREFS, filter: { ...ALL_STOCK_FILTER, kind: "sheets", badge: { not: ["adobe-stock"] } }, uploading: over.uploading ?? false, credSaved: { "adobe-stock": true } },
    runFactory, closeDialog,
  } as unknown as StockUploadApi;
}
const show = async (g = api()) => { await act(async () => { ui.render(<HistoryProvider><HistoryBar /><StockFactoryDialog g={g} /></HistoryProvider>); }); await settle(0); };

/** The user's three lines, built by hand in the window. */
async function buildDaily(name = "Adobe daily"): Promise<void> {
  await click("stock-factory-new");
  await type("stock-factory-name", name);
  await pickOnly(host, "factory-line-0-style", "base");
  await click("stock-factory-add-line");
  await pickOnly(host, "factory-line-1-style", "colored_wiggle");
  await type("factory-line-1-count", "10");
  await click("stock-factory-add-line");
  await pickOnly(host, "factory-line-2-kind", "sheets");
  await type("factory-line-2-count", "40");
}

beforeEach(() => {
  localStorage.clear();
  resetStockFactories();
  resetAppStore();
  runFactory.mockClear(); closeDialog.mockClear();
  helper = "ok";
  const docs: Record<string, string> = {};
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (helper === "down") throw new TypeError("Failed to fetch");
    const body = JSON.parse(String(init?.body ?? "{}")) as { items?: Array<{ key: string; text: string }> };
    for (const d of body.items ?? []) docs[d.key] = d.text;
    return new Response(JSON.stringify({ ok: true, saved: 1, documents: { ...docs }, path: "C:\\Users\\me\\IconSplitter\\library.sqlite" }), { status: 200 });
  }));
  host = document.createElement("div");
  document.body.append(host);
  ui = createRoot(host);
});
afterEach(() => { act(() => ui.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe("🏭 Factory", () => {
  it("opens on the ticked stock and says what a factory is when it has none", async () => {
    await show();
    expect((q("stock-factory-stock") as HTMLSelectElement).value).toBe("adobe-stock");
    expect(text("stock-factory-empty")).toMatch(/No factory for Adobe Stock yet/);
  });

  it("builds the user's chain line by line, with what each line can send while it is edited, and saves it under its name", async () => {
    await show();
    await buildDaily();
    expect(text("factory-line-0-ready")).toMatch(/15 of 30 ready/);
    expect(text("factory-line-0-ready")).toMatch(/4 not renamed/); // left out, and said why
    expect(text("factory-line-1-ready")).toMatch(/10 of 20 ready/);
    expect(text("factory-line-2-ready")).toMatch(/only 12 of the 40 are ready/);
    await click("stock-factory-save");
    expect(saved().map((f) => [f.name, f.lines.map((l) => [l.count, l.filter.kind, l.filter.style])])).toEqual([
      ["Adobe daily", [[15, "single", "base"], [10, "single", "colored_wiggle"], [40, "sheets", "all"]]],
    ]);
    expect(saved("shutterstock")).toEqual([]);
    expect(text("stock-factory-note")).toMatch(/Saved “Adobe daily” for Adobe Stock/);
    expect(text("stock-factory-saved")).toMatch(/In this browser and in the database/);
  });

  it("▶ Run is one press: it sends the plan that is shown beside it, with no second question", async () => {
    await show();
    await buildDaily();
    await click("stock-factory-save");
    const id = saved()[0].id;
    expect(text(`stock-factory-${id}`)).toMatch(/Single icons · Line stroke/);
    expect(text(`stock-factory-sum-${id}`)).toBe("Sends 37 icons · 74 files · 7 KB to Adobe Stock — JPG/PNG, EPS");
    await click(`stock-factory-run-${id}`);
    expect(runFactory).toHaveBeenCalledTimes(1);
    const [factory, plan] = runFactory.mock.calls[0];
    expect(factory.name).toBe("Adobe daily");
    expect(plan.lines.map((l) => l.icons)).toEqual([15, 10, 12]);
    expect(host.querySelector("[data-testid=stock-upload-confirm-dialog]")).toBeNull();
  });

  it("cannot run while an upload runs or when nothing is ready, and says which", async () => {
    await show();
    await buildDaily();
    await click("stock-factory-save");
    const id = saved()[0].id;
    await show(api({ uploading: true }));
    expect((q(`stock-factory-run-${id}`) as HTMLButtonElement).disabled).toBe(true);
    expect(text(`stock-factory-why-${id}`)).toMatch(/upload is running/);
    await show(api({ assigned: Object.fromEntries(ITEMS.map((i) => [i.id, ["adobe-stock"]])) }));
    expect((q(`stock-factory-run-${id}`) as HTMLButtonElement).disabled).toBe(true);
    expect(text(`stock-factory-why-${id}`)).toMatch(/already on Adobe Stock/);
  });

  it("takes a line from the list's current filters", async () => {
    await show();
    await click("stock-factory-new");
    await click("stock-factory-add-current");
    await type("stock-factory-name", "From filters");
    await click("stock-factory-save");
    expect(saved()[0].lines[1].filter).toEqual({ ...ALL_STOCK_FILTER, kind: "sheets", badge: { not: ["adobe-stock"] } });
  });

  it("is edited in place: order, count, a line less, the name; Back keeps the saved one", async () => {
    await show();
    await buildDaily();
    await click("stock-factory-save");
    const id = saved()[0].id;
    await click(`stock-factory-edit-${id}`);
    await click("factory-line-1-up");
    await click("factory-line-2-remove");
    await type("factory-line-0-count", "3");
    await type("stock-factory-name", "Short");
    await click("stock-factory-save");
    expect(saved().map((f) => [f.id, f.name, f.lines.map((l) => [l.count, l.filter.style])])).toEqual([[id, "Short", [[3, "colored_wiggle"], [15, "base"]]]]);
    await click(`stock-factory-edit-${id}`);
    await type("stock-factory-name", "Not wanted");
    await click("stock-factory-back");
    expect(saved()[0].name).toBe("Short");
  });

  it("refuses to save what cannot run, and says why", async () => {
    await show();
    await click("stock-factory-new");
    await click("stock-factory-save");
    expect(text("stock-factory-note")).toMatch(/Give the factory a name/);
    await type("stock-factory-name", "A");
    await type("factory-line-0-count", "0");
    await click("stock-factory-save");
    expect(text("stock-factory-note")).toMatch(/Line 1: say how many/);
    expect(saved()).toEqual([]);
  });

  it("a click beside the window or Escape does not throw a draft away; without a draft they close it", async () => {
    await show();
    await click("stock-factory-new");
    await click("stock-factory-backdrop");
    await act(async () => { q("stock-factory-name")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(closeDialog).not.toHaveBeenCalled();
    expect(q("stock-factory-name")).not.toBeNull();
    await click("stock-factory-back");
    await click("stock-factory-backdrop");
    expect(closeDialog).toHaveBeenCalledTimes(1);
  });

  it("is kept for each stock separately, and can be copied to another", async () => {
    await show();
    await buildDaily();
    await click("stock-factory-save");
    await type(`stock-factory-copy-${saved()[0].id}`, "shutterstock");
    expect(saved("shutterstock").map((f) => [f.name, f.lines.length])).toEqual([["Adobe daily", 3]]);
    expect(saved()).toHaveLength(1);
    expect((q("stock-factory-stock") as HTMLSelectElement).value).toBe("shutterstock"); // shown where the copy is
    expect(text(`stock-factory-sum-${saved("shutterstock")[0].id}`)).toMatch(/to Shutterstock/);
  });

  it("Remove takes it away at once, and Undo beside the note brings it back", async () => {
    await show();
    await buildDaily();
    await click("stock-factory-save");
    await click(`stock-factory-remove-${saved()[0].id}`);
    expect(saved()).toEqual([]);
    expect(text("stock-factory-note")).toMatch(/Removed “Adobe daily”/);
    await click("stock-factory-undo");
    expect(saved().map((f) => f.name)).toEqual(["Adobe daily"]);
  });

  it("says when it is not in the database — and keeps it in the browser", async () => {
    helper = "down";
    await show();
    await buildDaily();
    await click("stock-factory-save");
    expect(text("stock-factory-saved")).toMatch(/In this browser only — not in the database: the helper is not running/);
    expect(saved()).toHaveLength(1);
  });
});
