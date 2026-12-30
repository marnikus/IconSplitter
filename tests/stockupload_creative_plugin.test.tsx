// @vitest-environment happy-dom
// Creative Market through the plugin in the user's own Chrome (user, 2026-12-30): the choice in the card, the plugin's
// state and how to put it into Chrome, what the confirmation says, and that ⇪ Upload, a factory and ⏱ Auto upload all go
// the chosen way. The helper is a stand-in; nothing leaves the test.

import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CREATIVE_DEFAULTS, CREATIVE_ID, CREATIVE_OPTIONS, CREATIVE_PRESET, creativeSettingsOf } from "../src/lib/stockupload/creativemarket";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { DEFAULT_STOCK_STATE } from "../src/lib/stockupload/presets";
import type { RasterDeps, RasterTarget } from "../src/lib/upload/raster";
import { resetAdobeRun } from "../src/stockupload/adoberun";
import CreativeRunNote from "../src/stockupload/CreativeRunNote";
import { loadCreativeSettings, saveCreativeSettings } from "../src/stockupload/creativesettings";
import { planFactory, stockPool } from "../src/stockupload/factorydraw";
import type { UploadFactory } from "../src/stockupload/factorymodel";
import { runFactory } from "../src/stockupload/factoryrun";
import { resetStockHistory } from "../src/stockupload/historystore";
import { createStockRefs, type StockModelAction, type StockUploadModel } from "../src/stockupload/model";
import { DEFAULT_STOCK_PREFS } from "../src/stockupload/prefsstore";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import { executeStockUploadBatch } from "../src/stockupload/runupload";
import StockCreativeSettings from "../src/stockupload/StockCreativeSettings";
import type { OpsCtx } from "../src/stockupload/uploadops";
import { getRowBadgeState, resetRowBadges, setRowBadgeState } from "../src/upload/rowbadgestore";
import { badgesOn, folderOf, packages, withSvg } from "./helpers/factoryitems";
import { minimalJpeg } from "./helpers/minijpeg";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/lib/upload/raster", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/lib/upload/raster")>();
  const deps = (target: RasterTarget): RasterDeps => ({ render: async () => ({}) as HTMLCanvasElement, encode: async () => minimalJpeg(target.width, target.height) });
  return { ...real, rasterizeJpeg: (svg: string, target: RasterTarget) => real.rasterizeJpeg(svg, target, deps(target)) };
});

const PLACE = "C:\\Users\\me\\IconSplitter\\chrome-plugin";
const SHEETS = withSvg(packages("garden", 2, { sheet: true })), PRESETS = { ...DEFAULT_STOCK_STATE, targetOptions: CREATIVE_OPTIONS };
let host: HTMLDivElement, root: Root, plugin: { status: number; body: object }, asked: string[], starts: any[];
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const words = (id: string) => (byId(id)?.textContent ?? "").replace(/\s+/g, " ").trim();
const press = (id: string) => act(async () => { byId(id)!.click(); });
const card = () => act(async () => { root.render(<StockCreativeSettings />); });
const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 5); }); });
const is = (state: string) => { plugin = { status: 200, body: { ok: true, state, folder: PLACE } }; };

beforeEach(() => {
  localStorage.clear(); resetAdobeRun(); resetStockHistory(); resetRowBadges(); setRowBadgeState(badgesOn({}));
  asked = []; starts = []; is("here");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const { pathname, search } = new URL(url), json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    asked.push(pathname + search);
    if (pathname === "/health") return json({ ftps: { ready: true }, sftp: { ready: true } });
    if (pathname === "/creative-web/plugin/status") return json(plugin.body, plugin.status);
    if (pathname === "/creative-web/file") return json({ ok: true, file: "f" });
    if (pathname === "/creative-web/start") { starts.push(JSON.parse(init!.body as string)); return json({ ok: true, runId: `r${starts.length}` }); }
    const products = (starts.at(-1)?.products ?? []).map((p: { id: string; title: string }) => ({ id: p.id, title: p.title, state: "published" }));
    return json({ run: { runId: `r${starts.length}`, job: "creative", state: "ended", progress: null, result: { ok: true, code: "", reason: "", submitted: products.length, products, publish: true } } });
  }));
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); resetAdobeRun(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("the choice in the card", () => {
  const circle = (by: string) => (byId(`stock-creative-by-${by}`) as HTMLInputElement).checked;
  it("nothing chosen and no plugin: the app's own window; what is chosen by hand is kept", async () => {
    is("away"); await card(); await settle();
    expect([loadCreativeSettings().by, circle("window"), byId("stock-creative-plugin")]).toEqual([null, true, null]);
    await press("stock-creative-by-plugin"); is("here");
    await act(async () => { root.render(null); }); await card(); await settle();
    expect([loadCreativeSettings().by, words("stock-creative-plugin")]).toEqual(["plugin", "✓ The plugin in your Chrome is connected."]);
    await press("stock-creative-by-window"); asked = [];
    await settle();
    expect([loadCreativeSettings().by, byId("stock-creative-plugin"), asked]).toEqual(["window", null, []]); // chosen: nobody looks, nothing moves it
    expect(["plugin", "window", "else", undefined].map((by) => creativeSettingsOf({ by }).by)).toEqual(["plugin", "window", null, null]);
  });

  it("nothing chosen and the plugin is there: it is taken, and the circle shows it (user, 2026-12-30: “why it run new chrome”)", async () => {
    await card(); await settle();
    expect([loadCreativeSettings().by, circle("plugin"), circle("window")]).toEqual(["plugin", true, false]);
    expect(words("stock-creative-plugin")).toContain("connected");
  });

  it("another answer in the card is no choice of the window", async () => {
    is("away"); await card(); await settle();
    await press("stock-creative-finish-draft");
    expect([loadCreativeSettings().finish, loadCreativeSettings().by]).toEqual(["draft", null]);
  });

  it("says how to put the plugin into Chrome, in three steps, with both addresses to copy", async () => {
    const copied: string[] = [];
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(async (text) => { copied.push(text); });
    is("away"); saveCreativeSettings({ ...CREATIVE_DEFAULTS, by: "plugin" });
    await card(); await settle();
    expect(byId("stock-creative-plugin")!.dataset.state).toBe("away");
    expect(byId("stock-creative-plugin")!.querySelectorAll("li")).toHaveLength(3);
    expect(words("stock-creative-plugin")).toMatch(/chrome:\/\/extensions.*Developer mode.*Load unpacked/);
    expect(words("stock-creative-plugin")).toContain(PLACE);
    await press("stock-creative-plugin-copy-page"); await press("stock-creative-plugin-copy-place");
    expect([copied, words("stock-creative-plugin-copy-place")]).toEqual([["chrome://extensions", PLACE], "✓ Copied"]);
  });

  it("looks again by itself: once it is in Chrome, the steps go", async () => {
    vi.useFakeTimers();
    try {
      is("away"); saveCreativeSettings({ ...CREATIVE_DEFAULTS, by: "plugin" });
      await card(); await act(async () => { await vi.advanceTimersByTimeAsync(10); });
      expect(byId("stock-creative-plugin")!.dataset.state).toBe("away");
      is("here");
      await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
      expect(byId("stock-creative-plugin")!.dataset.state).toBe("here");
    } finally { vi.useRealTimers(); }
  });

  it("an older plugin and a helper that does not know it are told, each in its own words", async () => {
    is("old"); saveCreativeSettings({ ...CREATIVE_DEFAULTS, by: "plugin" });
    await card(); await settle();
    expect(words("stock-creative-plugin")).toMatch(/renews itself/);
    await act(async () => { root.render(null); });
    plugin = { status: 404, body: { reason: "not found" } };
    await card(); await settle();
    expect(words("stock-creative-plugin")).toMatch(/helper is older than this feature/);
  });
});

describe("before the start", () => {
  const plan = () => buildStockUploadPlan({ items: SHEETS, checkedIds: SHEETS.map((i) => i.id), presets: DEFAULT_STOCK_STATE.presets, checkedTargets: [CREATIVE_ID], formats: DEFAULT_STOCK_STATE.formats, targetOptions: CREATIVE_OPTIONS });
  it("the confirmation says where the window opens", async () => {
    is("away"); saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no" });
    await act(async () => { root.render(<CreativeRunNote plan={plan()} />); }); await settle();
    expect(words("stock-creative-note")).toContain("A browser window opens: sign in there if it asks.");
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no", by: "plugin" });
    await act(async () => { root.render(<CreativeRunNote key="again" plan={plan()} />); });
    expect(words("stock-creative-note")).toContain("The plugin opens a window in your own Chrome: leave it open until the end, and sign in there if it asks.");
    is("here"); saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no" });
    await act(async () => { root.render(<CreativeRunNote key="found" plan={plan()} />); }); await settle();
    expect(words("stock-creative-note")).toContain("The plugin opens a window in your own Chrome");
  });

  const upload = async () => {
    const reasons: string[] = [];
    await executeStockUploadBatch(plan(), { root: folderOf(SHEETS), bridgeUrl: "http://127.0.0.1:1", signal: new AbortController().signal, loadCreds: async () => null, onTaskResult: (_t, res) => { if (!res.ok) reasons.push(res.reason); } });
    return reasons;
  };

  it("⇪ Upload goes the chosen way", async () => {
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no", by: "window" });
    await upload();
    expect([starts.map((s) => s.by), asked.filter((at) => at.includes("plugin"))]).toEqual([["window"], []]);
    resetStockHistory(); saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no", by: "plugin" });
    await upload();
    expect([starts.map((s) => s.by), asked.filter((at) => at.includes("plugin"))]).toEqual([["window", "plugin"], ["/creative-web/plugin/status?wait=1"]]);
  }, 30_000);

  it("nothing chosen: the plugin when it is there, else the window", async () => {
    is("away"); saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no" });
    await upload();
    expect([starts.map((s) => s.by), loadCreativeSettings().by]).toEqual([["window"], null]);
    is("here"); resetStockHistory();
    await upload();
    expect([starts.map((s) => s.by), loadCreativeSettings().by]).toEqual([["window", "plugin"], "plugin"]);
  }, 30_000);

  it("without the plugin nothing is prepared or sent, and every row says why", async () => {
    is("away"); saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no", by: "plugin" });
    const reasons = await upload();
    expect([starts, asked.filter((at) => at.startsWith("/creative-web/file")), new Set(reasons).size]).toEqual([[], [], 1]);
    expect(reasons[0]).toMatch(/plugin in your Chrome does not answer/);
  }, 30_000);
});

it("a factory, by hand or from ⏱ Auto upload, goes the chosen way too", async () => {
  saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no" }); // nothing chosen, as in the user's app: the plugin is there
  const SHOP: UploadFactory = { id: "f1", stockId: CREATIVE_ID, name: "Shop", updatedAt: "", lines: [{ id: "l", count: 2, filter: ALL_STOCK_FILTER }] };
  const model = { prefs: { ...DEFAULT_STOCK_PREFS, bridgeUrl: "http://127.0.0.1:1" }, uploading: false, progress: null, dialog: null } as unknown as StockUploadModel, r = createStockRefs();
  r.root.current = folderOf(SHEETS);
  const c = { model, items: SHEETS, checked: [], presetState: PRESETS, rowBadges: getRowBadgeState(), r, dispatch: (a: StockModelAction) => { if (a.type === "patch") Object.assign(model, a.patch); }, say: vi.fn(), runScan: vi.fn() } as unknown as OpsCtx;
  const plan = planFactory(SHOP, stockPool(CREATIVE_PRESET, { items: SHEETS, presetState: PRESETS, rowBadges: getRowBadgeState(), combine: false }));
  expect(await runFactory(c, SHOP, plan, true)).toMatchObject({ failed: 0, creative: { products: [{ state: "published" }, { state: "published" }] } });
  expect(starts.map((s) => s.by)).toEqual(["plugin"]);
}, 30_000);
