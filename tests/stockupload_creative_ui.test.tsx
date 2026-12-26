// @vitest-environment happy-dom
// Creative Market in the Upload tab: its card in the stock panel, what the confirmation says
// before anything is made in the user's shop, the bar, and the window at the end.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdobeEnd } from "../src/lib/stockupload/adobewebclient";
import { CREATIVE_DEFAULTS, CREATIVE_ID, CREATIVE_OPTIONS, type CreativeMade } from "../src/lib/stockupload/creativemarket";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { DEFAULT_STOCK_STATE } from "../src/lib/stockupload/presets";
import { publishProcess } from "../src/lib/processslot";
import { adobeSlot, resetAdobeRun, type AdobeProcess } from "../src/stockupload/adoberun";
import CreativeRunNote from "../src/stockupload/CreativeRunNote";
import { loadCreativeSettings, saveCreativeSettings } from "../src/stockupload/creativesettings";
import type { StockFtpActions } from "../src/stockupload/ftpactions";
import StockAdobeProgress from "../src/stockupload/StockAdobeProgress";
import StockFtpPanel from "../src/stockupload/StockFtpPanel";
import { performStartUpload, type OpsCtx } from "../src/stockupload/uploadops";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";
import { packages, withSvg } from "./helpers/factoryitems";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const words = (id: string) => byId(id)!.textContent!.replace(/\s+/g, " ");
const SHEETS = withSvg(packages("garden", 2, { sheet: true }));
const planOf = (ids = SHEETS.map((i) => i.id)) => buildStockUploadPlan({
  items: SHEETS, checkedIds: ids, presets: DEFAULT_STOCK_STATE.presets, checkedTargets: [CREATIVE_ID], formats: DEFAULT_STOCK_STATE.formats, targetOptions: CREATIVE_OPTIONS,
});

beforeEach(() => {
  localStorage.clear(); resetAdobeRun();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); resetAdobeRun(); vi.unstubAllGlobals(); });

describe("its card in the stock panel", () => {
  const show = (id: string) => act(async () => {
    root.render(<StockFtpPanel presetState={{ ...DEFAULT_STOCK_STATE, activePresetId: id }} ftpOpen bridgeUrl="" credSaved={{}} testStatus={{ busy: false, ok: null, note: "", certSha256: null }}
      actions={{} as StockFtpActions} onToggleOpen={vi.fn()} onBridgeUrl={vi.fn()} />);
  });
  const choose = (id: string, value: string) => act(async () => {
    const el = byId(id) as HTMLInputElement, proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });

  it("asks for answers, not for an address or a password", async () => {
    await show(CREATIVE_ID);
    expect([byId("stock-creative-settings"), byId("stock-ftp-connection-group"), byId("stock-ftp-cred-box")].map((el) => el !== null)).toEqual([true, false, false]);
    expect(byId("stock-open-creative")!.getAttribute("href")).toBe("https://creativemarket.com/account/dashboard/products");
    await show("shutterstock");
    expect([byId("stock-creative-settings"), byId("stock-ftp-connection-group"), byId("stock-ftp-cred-box")].map((el) => el !== null)).toEqual([false, true, true]);
  });

  it("keeps what is chosen; the AI question has no answer of its own", async () => {
    await show(CREATIVE_ID);
    expect((byId("stock-creative-ai") as HTMLSelectElement).value).toBe("");
    await choose("stock-creative-ai", "no"); await choose("stock-creative-subcategory", "Solid"); await choose("stock-creative-personal", "19");
    expect(loadCreativeSettings()).toEqual({ ...CREATIVE_DEFAULTS, ai: "no", subcategory: "Solid", personal: 19, finish: "publish" });
    await act(async () => { byId("stock-creative-finish-draft")!.click(); });
    expect(loadCreativeSettings().finish).toBe("draft");
  });

  it("does not keep a price that is none", async () => {
    await show(CREATIVE_ID);
    for (const wrong of ["", "0", "2.5", "20000"]) await choose("stock-creative-commercial", wrong);
    expect(loadCreativeSettings().commercial).toBe(17);
  });
});

describe("before the start", () => {
  const start = () => {
    const say = vi.fn(), dispatch = vi.fn();
    performStartUpload({
      model: { uploading: false, prefs: { combineTitleDescription: false, uploadLimit: 0 } }, items: SHEETS, checked: SHEETS.map((i) => i.id), rowBadges: { assigned: {} },
      presetState: { ...DEFAULT_STOCK_STATE, checkedTargets: [CREATIVE_ID] }, say, dispatch,
    } as unknown as OpsCtx);
    return { say, dispatch };
  };

  it("does not even ask for a confirmation until the AI question is answered", () => {
    const refused = start();
    expect([refused.say.mock.calls, refused.dispatch.mock.calls]).toEqual([[[expect.stringMatching(/Answer Yes or No first/), true]], []]);
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no" });
    const asked = start();
    expect([asked.say.mock.calls.length, asked.dispatch.mock.calls[0][0].patch.dialog.kind]).toEqual([0, "confirmUpload"]);
  });

  it("says how many products, at which prices, and whether they go on sale", async () => {
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no", finish: "draft" });
    await act(async () => { root.render(<CreativeRunNote plan={planOf()} />); });
    expect(words("stock-creative-note")).toMatch(/2 products, one per item, are made in your shop: saved as draft, not on sale\. Each has one ZIP with JPG, SVG and EPS, and two previews: as it is, and on white\. Icons › Outline\. Personal \$14, Commercial \$17, Extended Commercial \$56\. Generative AI used: No\./);
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "yes", finish: "publish" });
    await act(async () => { root.render(<CreativeRunNote key="again" plan={planOf([SHEETS[0].id])} />); });
    expect(words("stock-creative-note")).toMatch(/1 product, one per item, is made in your shop: published, on sale at once\..*Generative AI used: Yes/);
    await act(async () => { root.render(<CreativeRunNote plan={{ ...planOf(), tasks: [] }} />); });
    expect(byId("stock-creative-note")).toBeNull();
  });
});

describe("the bar and the end window", () => {
  const made = (id: string, state: CreativeMade["state"], patch: Partial<CreativeMade> = {}): CreativeMade => ({ id, title: `Title ${id}`, state, path: `/account/products/${id}/edit`, note: "", unknownTags: [], leftTags: [], ...patch });
  const end = (patch: Partial<AdobeEnd>): AdobeEnd => ({ ok: true, code: "", reason: "", submitted: 0, shortened: 0, submits: 0, tried: null, unsure: 0, stuck: [], trial: false, steps: [], inNew: null, asked: [], publish: false, ...patch });
  const LIVE = { phase: "tags", round: 1, total: 2, onPage: 0, submitted: 0, shortened: 0, stuck: 0, name: "Title a", checked: 0, waitUntil: null };
  const show = async (p: Partial<AdobeProcess>, uploading = false) => {
    await act(async () => { root.render(<StockAdobeProgress g={{ model: { uploading, prefs: { bridgeUrl: "" } } } as unknown as StockUploadApi} />); });
    await act(async () => { publishProcess(adobeSlot, { runId: "r1", job: "creative", auto: false, matched: null, live: LIVE, end: null, cancelling: false, open: false, ...p }); });
  };

  const bar = () => byId("stock-adobe-progress-header");

  it("stands on the upload's bar while that one works, and alone after a reload", async () => {
    await show({}, true);
    expect(bar()).toBeNull();
    await show({});
    expect(bar()!.textContent).toMatch(/Making products on Creative Market.*product 1 of 2 · Adding the tags · Title a/);
  });

  it("calls the person, also while the upload's bar works, and quotes a question it does not know", async () => {
    await show({ live: { ...LIVE, phase: "human", name: "Verify your shop", waitUntil: Date.now() + 60_000 } }, true);
    expect(words("stock-attention")).toMatch(/Creative Market asks something.*It says: “Verify your shop”/);
  });

  it("lists every product with its state, its link, and the keywords that are no tags", async () => {
    await show({ open: true, end: end({ submitted: 1, products: [made("a", "draft", { unknownTags: ["harvest", "pear"] }), made("b", "failed", { note: "the page has no field for tags" })] }) });
    expect(words("stock-creative-result")).toMatch(/! 1 product saved as draft, 1 product not made.*Drafts are not on sale yet.*Draft Title a.*open it.*2 keywords are no tags there.*harvest, pear.*Not made Title b — the page has no field for tags/);
    expect(document.querySelector('[data-testid="stock-creative-product"] a')!.getAttribute("href")).toBe("https://creativemarket.com/account/products/a/edit");
    expect(byId("stock-creative-result")!.dataset.good).toBe("false");
    await act(async () => { byId("stock-creative-result-close")!.click(); });
    expect(byId("stock-creative-result")).toBeNull();
  });

  it("is a full success only when every product ended as wished", async () => {
    await show({ open: true, end: end({ submitted: 1, products: [made("a", "draft")] }) });
    expect(byId("stock-creative-result")!.dataset.good).toBe("true");
    await show({ open: true, end: end({ submitted: 1, publish: true, products: [made("a", "draft", { note: "Creative Market did not publish it: add 3 pictures" })] }) });
    expect(byId("stock-creative-result")!.dataset.good).toBe("false");
    await show({ open: true, end: end({ ok: false, code: "auth", reason: "nobody signed in", products: [] }) });
    expect(words("stock-creative-result")).toMatch(/! No product was made.*It stopped: nobody signed in\./);
  });
});
