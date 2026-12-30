// @vitest-environment happy-dom
// Creative Market in the window ⏱ Auto upload (2026-12-30): its own rules (no review to look at, the fewest icons of a
// sheet), its prices and answers in the same window, and its line. The upload itself is a stand-in.

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CREATIVE_DEFAULTS, CREATIVE_ID, CREATIVE_OPTIONS } from "../src/lib/stockupload/creativemarket";
import { DEFAULT_STOCK_STATE } from "../src/lib/stockupload/presets";
import { resetAdobeRun } from "../src/stockupload/adoberun";
import { resetAutoTick } from "../src/stockupload/autodriver";
import type { AutoStockId } from "../src/stockupload/automodel";
import { getAuto, resetAuto } from "../src/stockupload/autostore";
import { loadCreativeSettings, saveCreativeSettings } from "../src/stockupload/creativesettings";
import type { FactoryEnd } from "../src/stockupload/factoryrun";
import { putStockFactory, resetStockFactories } from "../src/stockupload/factorystore";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import StockAutoDialog from "../src/stockupload/StockAutoDialog";
import StockAutoStrip from "../src/stockupload/StockAutoStrip";
import { useAutoUpload } from "../src/stockupload/useAutoUpload";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";
import { badgesOn, packages, withSvg } from "./helpers/factoryitems";

const HOUR = 3_600_000;
let host: HTMLDivElement, root: Root;
let upload: ReturnType<typeof vi.fn>;
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => (byId(id)?.textContent ?? "").replace(/\s+/g, " ");
const press = (id: string) => act(async () => { byId(id)!.click(); });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const set = (id: string, value: string) => act(async () => {
  const el = byId(id) as HTMLInputElement, select = el.tagName === "SELECT";
  Object.getOwnPropertyDescriptor(select ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event(select ? "change" : "input", { bubbles: true }));
});
const SHEETS = withSvg(packages("garden", 4, { sheet: true })).map((item, k) => ({ ...item, sheetIcons: [3, 6, 12, 18][k] }));
const PRESETS = { ...DEFAULT_STOCK_STATE, targetOptions: CREATIVE_OPTIONS }, BADGES = badgesOn({});

function Tab() {
  const [dialog, setDialog] = useState<AutoStockId | "first" | null>(null);
  const g = {
    model: { uploading: false, busy: null, rootName: "ws", discovery: { items: SHEETS }, prefs: { bridgeUrl: "http://127.0.0.1:47391", combineTitleDescription: false } },
    items: SHEETS, presetState: PRESETS, rowBadges: BADGES, autoUpload: upload, openAuto: (of?: AutoStockId) => setDialog(of ?? "first"), openFactories: () => undefined, closeDialog: () => setDialog(null),
  } as unknown as StockUploadApi;
  const mine = useAutoUpload(g);
  return <><StockAutoStrip g={g} mine={mine} />{dialog !== null && <StockAutoDialog g={g} stock={dialog === "first" ? undefined : dialog} />}</>;
}
const openWindow = async () => { await act(async () => { root.render(<Tab />); }); await press("stock-auto-open"); await press("stock-auto-use-creative-market"); };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-30T12:00:00Z") });
  localStorage.clear();
  resetAdobeRun(); resetStockFactories(); resetAutoTick(); resetAuto();
  saveCreativeSettings(CREATIVE_DEFAULTS);
  putStockFactory({ id: "f1", stockId: CREATIVE_ID, name: "Shop", updatedAt: "", lines: [{ id: "l1", count: 2, filter: { ...ALL_STOCK_FILTER } }] });
  upload = vi.fn(async (): Promise<FactoryEnd> => ({ files: 6, failed: 0, cancelled: false, reason: null, creative: { publish: true, asked: 2, products: [1, 2].map((n) => ({ id: `${n}`, title: "", state: "published" as const, path: "", note: "", unknownTags: [], leftTags: [] })) } }));
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("nothing is asked of the shop"); }));
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("the window", () => {
  it("asks for the fewest icons and the AI answer before it can be turned on; prices and Publish are there too", async () => {
    await openWindow();
    expect(text("stock-auto-settings")).toMatch(/Every hours run the factory.*Take only sheets with at least icons.*Publish/);
    expect([byId("stock-auto-below"), byId("stock-auto-wait"), byId("stock-adobe-terms")]).toEqual([null, null, null]);
    expect((byId("stock-auto-every") as HTMLInputElement).value).toBe("24");
    expect([text("stock-auto-why"), byId("stock-auto-start")!.hasAttribute("disabled"), byId("stock-auto-forecast")]).toEqual([expect.stringMatching(/how many icons a sheet must have at least/), true, null]);
    await set("stock-auto-icons", "6");
    expect(text("stock-auto-why")).toMatch(/Creative Market: answer “Generative AI used\?”/);
    expect(text("stock-auto-forecast")).toBe("One upload would now make 2 products, drawn at random by the factory.");
    await set("stock-creative-ai", "no");
    await press("stock-creative-price-add");
    expect([text("stock-auto-why"), loadCreativeSettings().priceRows.map((r) => r.from)]).toEqual(["", [6]]);
    expect(text("stock-auto-creative-terms")).toMatch(/again and again without asking.*on sale at once.*Gemini/);
    await press("stock-creative-finish-draft");
    expect(text("stock-auto-creative-terms")).toMatch(/saved as draft/);
    await press("stock-auto-start");
    expect(getAuto("creative-market")).toMatchObject({ settings: { minIcons: 6, everyH: 24, folder: "ws" }, state: { step: "upload" } });
  });

  it("says when too few sheets are that large", async () => {
    await openWindow();
    await set("stock-auto-icons", "50");
    expect(text("stock-auto-forecast")).toBe("Nothing can be uploaded now: nothing listed has 50 or more icons");
  });
});

describe("its line", () => {
  it("uploads at once, then every day; the shop is asked nothing in between", async () => {
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no", by: "window" });
    await openWindow();
    await set("stock-auto-icons", "12");
    await press("stock-auto-start");
    await wait(3000);
    expect(upload.mock.calls.map(([, plan]) => plan.lines[0].plan.tasks.map((t: { itemId: string }) => t.itemId).filter((id: string, k: number, all: string[]) => all.indexOf(id) === k).sort())).toEqual([["garden-2", "garden-3"]]);
    expect(text("stock-auto")).toMatch(/Creative Market.*Next upload to Creative Market in 23:59:5\d · makes 2 products with “Shop”.*2 products published/);
    await wait(23 * HOUR);
    expect(upload).toHaveBeenCalledTimes(1);
    await wait(HOUR + 3000);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes("-web/"))).toEqual([]);
  });
});
