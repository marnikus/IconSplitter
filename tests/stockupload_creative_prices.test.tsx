// @vitest-environment happy-dom
// Prices on Creative Market by the number of icons (user, 2026-12-30: "so I can set for 6 icon batch a different price
// than for the 12 icons sheet"): which row a sheet gets, the table in the card, and what the confirmation says.

import { act } from "react";
import { HistoryProvider, useHistory, type HistoryApi } from "../src/state/HistoryProvider";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextPriceRow, priceGroups, priceRowsOf, pricesFor, siteNames, type PriceList } from "../src/lib/stockupload/creativeprices";
import { CREATIVE_DEFAULTS, CREATIVE_ID, CREATIVE_OPTIONS, creativeSettingsOf } from "../src/lib/stockupload/creativemarket";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { DEFAULT_STOCK_STATE } from "../src/lib/stockupload/presets";
import CreativeRunNote from "../src/stockupload/CreativeRunNote";
import { loadCreativeSettings, saveCreativeSettings } from "../src/stockupload/creativesettings";
import StockCreativeSettings from "../src/stockupload/StockCreativeSettings";
import { packages, withSvg } from "./helpers/factoryitems";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row = (from: number, personal: number) => ({ from, personal, commercial: personal + 5, extended: personal * 4 });
const LIST: PriceList = { personal: 5, commercial: 7, extended: 20, priceRows: [row(6, 9), row(12, 15)] };

let host: HTMLDivElement;
let root: Root;
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const words = (id: string) => byId(id)!.textContent!.replace(/\s+/g, " ");
const press = (id: string) => act(async () => { byId(id)!.click(); });
const type = (id: string, value: string) => act(async () => {
  const el = byId(id) as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const leave = (id: string) => act(async () => { byId(id)!.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });

beforeEach(() => { localStorage.clear(); host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); });

describe("the price of a sheet", () => {
  it("is the one of the last row it reaches; fewer icons, or a number nobody knows, get the first one", () => {
    expect([1, 5, 6, 11, 12, 30, null].map((n) => pricesFor(LIST, n).personal)).toEqual([5, 5, 9, 9, 15, 15, 5]);
    expect(pricesFor({ ...LIST, priceRows: [] }, 30).personal).toBe(5);
    expect(siteNames(pricesFor(LIST, 12))).toEqual({ Personal: 15, Commercial: 20, "Extended Commercial": 60 });
  });

  it("is read strictly from what was saved: a damaged row costs that row, and two for one number are one", () => {
    expect(priceRowsOf([row(12, 15), row(6, 9), { from: 6, personal: 1, commercial: 1, extended: 1 }, { from: 1, personal: 3, commercial: 3, extended: 3 }, { from: 8, personal: 0, commercial: 3, extended: 3 }, { from: 9.5 }, null])).toEqual([row(6, 9), row(12, 15)]);
    expect([priceRowsOf("x"), creativeSettingsOf({ priceRows: 5 }).priceRows, CREATIVE_DEFAULTS.priceRows]).toEqual([[], [], []]);
  });

  it("a new row starts with the next usual number and the prices of the row before it", () => {
    expect(nextPriceRow({ ...LIST, priceRows: [] })).toEqual({ from: 6, personal: 5, commercial: 7, extended: 20 });
    expect(nextPriceRow(LIST)).toEqual({ ...row(12, 15), from: 18 });
    expect(nextPriceRow({ ...LIST, priceRows: [row(40, 1)] })?.from).toBe(46);
    expect(nextPriceRow({ ...LIST, priceRows: [row(999, 1)] })).toBeNull();
  });

  it("groups the products of an upload by price", () => {
    expect(priceGroups(LIST, [6, 9, 12, 18, 1, null]).map((g) => [g.products, g.icons, g.prices.personal])).toEqual([[2, "1 icon or a number not known", 5], [2, "6 to 9 icons", 9], [2, "12 to 18 icons", 15]]);
    expect(priceGroups(LIST, [12, 12]).map((g) => [g.products, g.icons])).toEqual([[2, "12 icons"]]);
  });
});

describe("the table in the card", () => {
  const show = () => act(async () => { root.render(<><StockCreativeSettings /><div data-testid="second"><StockCreativeSettings /></div></>); });
  const rows = () => [...byId("stock-creative-prices")!.querySelectorAll("tbody tr")].map((tr) => tr.querySelector("th")!.textContent!.replace(/\s+/g, " ").trim());

  it("has one price for all at first; a row more says for which sheets it is", async () => {
    await show();
    expect(rows()).toEqual(["Any number of icons"]);
    await press("stock-creative-price-add");
    await type("stock-creative-personal-6", "9");
    await press("stock-creative-price-add");
    await type("stock-creative-commercial-12", "25");
    expect(rows()).toEqual(["Fewer than 6 icons", "From to 11 icons", "From icons up"]);
    expect(loadCreativeSettings().priceRows).toEqual([{ from: 6, personal: 9, commercial: 17, extended: 56 }, { from: 12, personal: 9, commercial: 25, extended: 56 }]);
  });

  it("takes another number when the field is left, in its right place, and never one that is there already", async () => {
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, priceRows: [row(6, 9), row(12, 15)] });
    await show();
    await type("stock-creative-from-6", "20"); await leave("stock-creative-from-6");
    expect(loadCreativeSettings().priceRows).toEqual([row(12, 15), { ...row(6, 9), from: 20 }]);
    await type("stock-creative-from-20", "12"); await leave("stock-creative-from-20");
    await type("stock-creative-from-20", "1"); await leave("stock-creative-from-20");
    expect([loadCreativeSettings().priceRows.map((r) => r.from), (byId("stock-creative-from-20") as HTMLInputElement).value]).toEqual([[12, 20], "20"]);
  });

  it("a row is taken away, and the same card elsewhere on the page shows it at once", async () => {
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, priceRows: [row(6, 9), row(12, 15)] });
    await show();
    await press("stock-creative-price-remove-6");
    expect(loadCreativeSettings().priceRows).toEqual([row(12, 15)]);
    expect(byId("second")!.querySelectorAll("tbody tr")).toHaveLength(2);
    await type("stock-creative-personal", "3");
    expect((byId("second")!.querySelector('[data-testid="stock-creative-personal"]') as HTMLInputElement).value).toBe("3");
  });

  it("one Undo brings a removed row back, with its prices", async () => {
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, priceRows: [row(6, 9), row(12, 15)] });
    let hist: HistoryApi | null = null;
    const Tap = () => { hist = useHistory(); return null; };
    await act(async () => { root.render(<HistoryProvider><Tap /><StockCreativeSettings /></HistoryProvider>); });
    await press("stock-creative-price-remove-12");
    expect(loadCreativeSettings().priceRows).toEqual([row(6, 9)]);
    await act(async () => { await hist!.undo(); });
    expect(loadCreativeSettings().priceRows).toEqual([row(6, 9), row(12, 15)]);
  });

  it("does not keep a price that is none", async () => {
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, priceRows: [row(6, 9)] });
    await show();
    for (const wrong of ["", "0", "2.5", "20000"]) await type("stock-creative-extended-6", wrong);
    expect(loadCreativeSettings().priceRows[0].extended).toBe(36);
  });
});

describe("the confirmation", () => {
  const SHEETS = withSvg(packages("garden", 3, { sheet: true })).map((item, k) => ({ ...item, sheetIcons: [6, 9, 12][k] }));
  const planOf = (n: number) => buildStockUploadPlan({
    items: SHEETS, checkedIds: SHEETS.slice(0, n).map((i) => i.id), presets: DEFAULT_STOCK_STATE.presets, checkedTargets: [CREATIVE_ID], formats: DEFAULT_STOCK_STATE.formats, targetOptions: CREATIVE_OPTIONS,
  });

  it("says each price with the products it is for; one price for all stays one sentence", async () => {
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no", priceRows: [row(6, 9), row(12, 15)] });
    await act(async () => { root.render(<CreativeRunNote plan={planOf(3)} />); });
    expect(words("stock-creative-note")).toMatch(/2 products with 6 to 9 icons: Personal \$9, Commercial \$14, Extended Commercial \$36.*1 product with 12 icons: Personal \$15, Commercial \$20, Extended Commercial \$60/);
    await act(async () => { root.render(<CreativeRunNote key="one" plan={planOf(2)} />); });
    expect(words("stock-creative-note")).toMatch(/Icons › Outline\. Personal \$9, Commercial \$14, Extended Commercial \$36\. Generative AI used: No\./);
  });
});
