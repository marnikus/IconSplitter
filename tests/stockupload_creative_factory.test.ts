// @vitest-environment happy-dom
// A factory's run to Creative Market, as ⏱ Auto upload starts it (2026-12-30): every product with the price of its number
// of icons, no window at the end, what became of the products, Cancel in the robot's bar, and no second try of a product
// that may be in the shop already. The helper is a stand-in; nothing leaves the test.

import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CREATIVE_DEFAULTS, CREATIVE_ID, CREATIVE_OPTIONS, CREATIVE_PRESET } from "../src/lib/stockupload/creativemarket";
import { DEFAULT_STOCK_STATE } from "../src/lib/stockupload/presets";
import type { RasterDeps, RasterTarget } from "../src/lib/upload/raster";
import { adobeSlot, resetAdobeRun, resumeAdobeRun, stopAdobeRun } from "../src/stockupload/adoberun";
import { resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { creativeOpen } from "../src/stockupload/creativeopen";
import { saveCreativeSettings } from "../src/stockupload/creativesettings";
import { planFactory, stockPool } from "../src/stockupload/factorydraw";
import type { UploadFactory } from "../src/stockupload/factorymodel";
import { runFactory } from "../src/stockupload/factoryrun";
import { resetStockHistory } from "../src/stockupload/historystore";
import { createStockRefs, type StockModelAction, type StockUploadModel } from "../src/stockupload/model";
import { DEFAULT_STOCK_PREFS } from "../src/stockupload/prefsstore";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import { LineReady } from "../src/stockupload/StockFactoryCard";
import type { OpsCtx } from "../src/stockupload/uploadops";
import { getRowBadgeState, resetRowBadges, setRowBadgeState } from "../src/upload/rowbadgestore";
import { badgesOn, folderOf, packages, withSvg } from "./helpers/factoryitems";
import { minimalJpeg } from "./helpers/minijpeg";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("../src/lib/upload/raster", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/lib/upload/raster")>();
  const deps = (target: RasterTarget): RasterDeps => ({ render: async () => ({}) as HTMLCanvasElement, encode: async () => minimalJpeg(target.width, target.height) });
  return { ...real, rasterizeJpeg: (svg: string, target: RasterTarget) => real.rasterizeJpeg(svg, target, deps(target)) };
});

const URL_ = "http://127.0.0.1:1", COUNTS = [6, 12, 18];
const SHEETS = withSvg(packages("garden", 3, { sheet: true })).map((item, k) => ({ ...item, sheetIcons: COUNTS[k] }));
const PRESETS = { ...DEFAULT_STOCK_STATE, targetOptions: CREATIVE_OPTIONS };
/** One sheet per line, by its number of icons. */
const SHOP: UploadFactory = { id: "f1", stockId: CREATIVE_ID, name: "Shop", updatedAt: "", lines: COUNTS.map((n) => ({ id: `l${n}`, count: 1, filter: { ...ALL_STOCK_FILTER, iconCount: String(n) } })) };

let starts: any[], cancels: number;
/** What becomes of each product, by its number of icons; "hang" = the run works until it is cancelled. */
let fate: Record<string, string>;
const poolNow = () => stockPool(CREATIVE_PRESET, { items: SHEETS, presetState: PRESETS, rowBadges: getRowBadgeState(), combine: false, leaveOut: creativeOpen() });
const planNow = () => planFactory(SHOP, poolNow());

function panel() {
  const model = { prefs: { ...DEFAULT_STOCK_PREFS, bridgeUrl: URL_ }, uploading: false, progress: null, dialog: null } as unknown as StockUploadModel;
  const r = createStockRefs();
  r.root.current = folderOf(SHEETS);
  const dispatch = (a: StockModelAction) => { if (a.type === "patch") Object.assign(model, a.patch); };
  return { model, items: SHEETS, checked: [], presetState: PRESETS, rowBadges: getRowBadgeState(), r, dispatch, say: vi.fn(), runScan: vi.fn() } as unknown as OpsCtx;
}
const run = () => runFactory(panel(), SHOP, planNow(), true);

beforeEach(() => {
  localStorage.clear();
  resetAdobeRun(); resetStockHistory(); resetStockUploadBatches(); resetRowBadges(); setRowBadgeState(badgesOn({}));
  const row = (from: number, personal: number) => ({ from, personal, commercial: 20, extended: 60 });
  saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no", personal: 5, priceRows: [row(12, 15), row(18, 25)] });
  starts = []; cancels = 0; fate = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname, json = (body: object) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    if (at === "/health") return json({ ftps: { ready: true }, sftp: { ready: true } });
    if (at === "/creative-web/file") return json({ ok: true, file: "f" });
    if (at === "/creative-web/start") { starts.push(JSON.parse(init!.body as string)); return json({ ok: true, runId: `r${starts.length}` }); }
    if (at === "/creative-web/cancel") { cancels += 1; return json({ ok: true, cancelled: true }); }
    const { products = [] } = starts.at(-1) ?? {}, states = products.map((p: { id: string }) => fate[p.id] ?? "published");
    if (states.includes("hang") && cancels === 0) return json({ run: { runId: `r${starts.length}`, job: "creative", state: "running", progress: { phase: "tags", round: 1 }, result: null } });
    const rows = products.flatMap((p: { id: string; title: string }, k: number) => (states[k] === "hang" ? [] : [{ id: p.id, title: p.title, state: states[k], note: states[k] === "published" ? "" : `it is ${states[k]}` }]));
    const ok = !states.includes("unknown") && cancels === 0;
    return json({ run: { runId: `r${starts.length}`, job: "creative", state: "ended", progress: null, result: { ok, code: cancels > 0 ? "cancelled" : ok ? "" : "page", reason: "", submitted: 0, products: rows, publish: true } } });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("a factory's run to the shop", () => {
  it("gives every product the price of its number of icons, and tells what became of them without opening a window", async () => {
    const end = await run();
    expect(starts.map((s) => s.products.map((p: { prices: object }) => p.prices))).toEqual([[{ Personal: 5, Commercial: 17, "Extended Commercial": 56 }], [{ Personal: 15, Commercial: 20, "Extended Commercial": 60 }], [{ Personal: 25, Commercial: 20, "Extended Commercial": 60 }]]);
    expect(starts[0].form).not.toHaveProperty("prices"); // a helper of before refuses that, it does not sell at a wrong price
    expect(end).toMatchObject({ cancelled: false, creative: { publish: true, asked: 3, products: [{ state: "published" }, { state: "published" }, { state: "published" }] } });
    expect([adobeSlot.value?.auto, adobeSlot.value?.open, creativeOpen().size]).toEqual([true, false, 0]);
  }, 45_000);

  it("one product that fails does not hold the other lines back; its reason is told", async () => {
    fate = { "garden-0": "failed" };
    const end = await run();
    expect([starts.length, end.creative?.products.map((p) => p.state), end.reason]).toEqual([3, ["failed", "published", "published"], "it is failed"]);
    expect([...creativeOpen()]).toEqual([]); // nothing of it is there: it may go again
  }, 45_000);

  it("Cancel in the robot's bar ends the whole run and counts as Cancel", async () => {
    fate = { "garden-1": "hang" };
    const going = run();
    await vi.waitFor(() => { expect([starts.length, adobeSlot.value?.end]).toEqual([2, null]); }, { timeout: 18_000 });
    stopAdobeRun(URL_);
    expect(await going).toMatchObject({ cancelled: true, creative: { products: [{ state: "published" }] } });
    expect(starts).toHaveLength(2);
  }, 45_000);
});

describe("a product that may be in the shop already", () => {
  it("is not drawn again by itself, and the line says why; a known end lets go of it", async () => {
    fate = { "garden-0": "unknown", "garden-1": "failed", "garden-2": "failed" };
    await run();
    expect([...creativeOpen()]).toEqual(["garden-0"]);
    const plan = planNow();
    expect(plan.lines.map((l) => [l.icons, l.notKnown])).toEqual([[0, 1], [1, 0], [1, 0]]);
    expect(renderToStaticMarkup(LineReady({ line: plan.lines[0] }))).toContain("1 the shop may have already: look there");
  }, 45_000);

  it("stays so when the page was closed and the helper forgot the run; found again, its end counts", async () => {
    fate = { "garden-0": "hang", "garden-1": "hang", "garden-2": "hang" };
    void run();
    await vi.waitFor(() => { expect(starts).toHaveLength(1); }, { timeout: 18_000 });
    expect([...creativeOpen()]).toEqual(["garden-0"]);
    resetAdobeRun(); // the page is loaded again
    fate = { "garden-0": "published" };
    resumeAdobeRun(URL_);
    await vi.waitFor(() => { expect(adobeSlot.value?.end?.products).toHaveLength(1); }, { timeout: 18_000 });
    expect([[...creativeOpen()], getRowBadgeState().assigned["garden-0"]]).toEqual([[], [CREATIVE_ID]]);
  }, 45_000);
});
