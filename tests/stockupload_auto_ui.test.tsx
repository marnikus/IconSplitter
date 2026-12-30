// @vitest-environment happy-dom
// ⏱ Auto upload in the Upload tab: the window that turns it on, the line with the
// clock, and the whole circle — look, upload, wait, submit, look again — against a
// stubbed helper. Nothing leaves the test.

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RF123_STATEMENTS } from "../src/lib/stockupload/rf123submit";
import { getLogState, resetLogStore } from "../src/log/logstore";
import { resetAdobeRun } from "../src/stockupload/adoberun";
import { resetAutoTick } from "../src/stockupload/autodriver";
import { appendStockUploadBatch, resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { autoUploadIsOn, getAuto, resetAuto } from "../src/stockupload/autostore";
import { putStockFactory, resetStockFactories } from "../src/stockupload/factorystore";
import type { FactoryEnd } from "../src/stockupload/factoryrun";
import type { AutoStockId } from "../src/stockupload/automodel";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import StockAdobeProgress from "../src/stockupload/StockAdobeProgress";
import StockAutoDialog from "../src/stockupload/StockAutoDialog";
import StockAutoStrip from "../src/stockupload/StockAutoStrip";
import { useAutoUpload } from "../src/stockupload/useAutoUpload";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";
import { badgesOn, EPS_ONLY, packages } from "./helpers/factoryitems";

const MIN = 60_000, HOUR = 60 * MIN;
let host: HTMLDivElement;
let root: Root;
let calls: Array<{ path: string; body: unknown }>;
let looks: Array<Record<string, unknown>>;
let submitEnd: Record<string, unknown>;
let upload: ReturnType<typeof vi.fn>;
let uploading = false;
let folder = "ws";
let shutterLooks: Array<Record<string, unknown>>;
let rf123Looks: Array<Record<string, unknown>>;
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => byId(id)?.textContent ?? "";
const press = async (id: string) => { await act(async () => { byId(id)!.click(); }); };
const wait = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const type = async (id: string, value: string) => {
  const el = byId(id) as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
};
const started = (what: string, of = "adobe") => calls.filter((c) => c.path === `/${of}-web/${what}`).length;
const ITEMS = packages("line", 6); // Adobe and Shutterstock take the EPS alone here (EPS_ONLY), 123RF has its own two files
const ROW_BADGES = badgesOn({});

function Tab() {
  const [dialog, setDialog] = useState<string | null>(null), [stock, setStock] = useState<AutoStockId | undefined>();
  const g = {
    model: { uploading, busy: null, rootName: folder, discovery: { items: ITEMS }, prefs: { bridgeUrl: "http://127.0.0.1:47391", combineTitleDescription: false } },
    items: ITEMS, presetState: EPS_ONLY, rowBadges: ROW_BADGES, autoUpload: upload,
    openAuto: (of?: AutoStockId) => { setStock(of); setDialog("auto"); }, openFactories: () => setDialog("factory"), closeDialog: () => setDialog(null),
  } as unknown as StockUploadApi;
  const mine = useAutoUpload(g);
  return <><StockAutoStrip g={g} mine={mine} />{dialog === "auto" && <StockAutoDialog g={g} stock={stock} />}<StockAdobeProgress g={g} /></>;
}
const open = async () => { await act(async () => { root.render(<Tab />); }); };
const reload = async () => {
  await act(async () => { root.unmount(); });
  resetAdobeRun(); resetAutoTick(); resetAuto(false);
  root = createRoot(host);
  await open();
};
const turnOn = async (...stocks: AutoStockId[]) => {
  await open();
  await press("stock-auto-open");
  for (const stock of stocks.length === 0 ? ["adobe-stock"] : stocks) await press(`stock-auto-use-${stock}`);
  await press("stock-auto-start");
};
const lineOf = (stock: AutoStockId) => document.querySelector(`[data-testid="stock-auto"][data-stock="${stock}"]`)?.textContent ?? "";

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-23T12:00:00Z") });
  localStorage.clear();
  resetAdobeRun(); resetLogStore(); resetStockFactories(); resetAutoTick(); resetAuto(); resetStockUploadBatches();
  putStockFactory({ id: "f1", stockId: "adobe-stock", name: "Adobe v1", updatedAt: "", lines: [{ id: "l1", count: 2, filter: { ...ALL_STOCK_FILTER } }] });
  putStockFactory({ id: "f2", stockId: "shutterstock", name: "Other stock", updatedAt: "", lines: [{ id: "l2", count: 1, filter: { ...ALL_STOCK_FILTER } }] });
  putStockFactory({ id: "f3", stockId: "123rf", name: "123 v1", updatedAt: "", lines: [{ id: "l3", count: 1, filter: { ...ALL_STOCK_FILTER } }] });
  uploading = false;
  folder = "ws";
  rf123Looks = [{ inReview: 9, inNew: 0, blocked: null }];
  shutterLooks = [{ inReview: 9, inNew: 0, blocked: null }];
  calls = [];
  looks = [{ inReview: 12, inNew: 0, blocked: null }];
  submitEnd = { ok: true, submitted: 2, stuck: [], inNew: 0 };
  upload = vi.fn(async (): Promise<FactoryEnd> => ({ files: 2, failed: 0, cancelled: false, reason: null }));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url).replace("http://127.0.0.1:47391", "");
    calls.push({ path, body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
    const say = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (path === "/rf123-web/counts") return say({ ok: true, runId: `rc${started("counts", "rf123")}` });
    if (path === "/rf123-web/start") return say({ ok: true, runId: `rs${started("start", "rf123")}` });
    if (path.startsWith("/rf123-web/progress")) {
      const id = /runId=(\w+)/.exec(path)![1], looked = id.startsWith("rc");
      const got = looked ? { ok: true, ...(rf123Looks.length > 1 ? rf123Looks.shift() : rf123Looks[0]) } : { ...submitEnd, taken: 2, asked: [] };
      return say({ ok: true, run: { runId: id, job: looked ? "rf123-counts" : "123rf", state: "ended", progress: null, result: got } });
    }
    if (path === "/shutter-web/counts") return say({ ok: true, runId: `sc${started("counts", "shutter")}` });
    if (path === "/shutter-web/start") return say({ ok: true, runId: `ss${started("start", "shutter")}` });
    if (path.startsWith("/shutter-web/progress")) {
      const id = /runId=(\w+)/.exec(path)![1], looked = id.startsWith("sc");
      const got = looked ? { ok: true, ...(shutterLooks.length > 1 ? shutterLooks.shift() : shutterLooks[0]) } : { ...submitEnd, asked: [] };
      return say({ ok: true, run: { runId: id, job: looked ? "shutter-counts" : "shutterstock", state: "ended", progress: null, result: got } });
    }
    if (path === "/adobe-web/counts") return say({ ok: true, runId: `c${started("counts")}` });
    if (path === "/adobe-web/start") return say({ ok: true, runId: `s${started("start")}` });
    const runId = /runId=(\w+)/.exec(path)![1];
    const result = runId.startsWith("c") ? { ok: true, ...(looks.length > 1 ? looks.shift() : looks[0]) } : submitEnd;
    return say({ ok: true, run: { runId, job: runId.startsWith("c") ? "counts" : "submit", state: "ended", progress: null, result } });
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("turning it on", () => {
  it("is off at first and asks Adobe nothing", async () => {
    await open();
    await wait(3 * HOUR);
    expect(text("stock-auto-state")).toBe("Off");
    expect(calls).toEqual([]);
    expect(autoUploadIsOn()).toBe(false);
  });

  it("shows in one window what will be done, what would go now and Adobe's statements, before anything is sent", async () => {
    await open();
    await press("stock-auto-open");
    expect([byId("stock-auto-start")!.hasAttribute("disabled"), text("stock-auto-why")]).toEqual([true, "Tick a stock on top to turn it on."]);
    await press("stock-auto-use-adobe-stock");
    expect((byId("stock-auto-below") as HTMLInputElement).value).toBe("50");
    expect([...byId("stock-auto-factory")!.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Adobe v1"]); // only Adobe's
    expect(text("stock-auto-forecast")).toContain("2 files");
    expect(byId("stock-adobe-terms")).not.toBeNull();
    expect(byId("stock-adobe-ai")).not.toBeNull();
    await type("stock-auto-times", "3");
    expect(text("stock-auto-forecast")).toContain("6 files");
    expect(calls).toEqual([]);
    await press("stock-auto-start");
    expect(byId("stock-auto-dialog")).toBeNull();
    expect(text("stock-auto-state")).toBe("On");
    expect(getAuto("adobe-stock").settings).toMatchObject({ factoryId: "f1", times: 3, below: 50, everyH: 1, waitH: 1 });
  });

  it("cannot be turned on with a missing number or without a factory", async () => {
    await open();
    await press("stock-auto-open");
    await press("stock-auto-use-adobe-stock");
    await type("stock-auto-every", "");
    expect(byId("stock-auto-start")!.hasAttribute("disabled")).toBe(true);
    expect(text("stock-auto-why")).toMatch(/hours/);
    await press("stock-auto-close");
    await act(async () => { resetStockFactories(); });
    await press("stock-auto-open");
    await press("stock-auto-use-adobe-stock");
    expect(text("stock-auto-why")).toMatch(/factory/i);
    expect(byId("stock-auto-start")!.hasAttribute("disabled")).toBe(true);
  });
});

describe("the circle", () => {
  it("looks, uploads the factory, waits an hour, submits all of New, and looks again an hour later", async () => {
    looks = [{ inReview: 12, inNew: 1, blocked: null }, { inReview: 12, inNew: 3, blocked: null }, { inReview: 90, inNew: 0, blocked: null }];
    await turnOn();
    await wait(5000);
    expect(upload).toHaveBeenCalledTimes(1);
    const [factory, plan] = upload.mock.calls[0];
    expect([factory.name, plan.files]).toEqual(["Adobe v1", 2]);
    expect(text("stock-auto-line")).toContain("2 files were uploaded");
    expect(text("stock-auto-clock")).toMatch(/^0:59:5\d$/);
    expect(started("start")).toBe(0);
    await wait(HOUR + 3000);
    expect(calls.find((c) => c.path === "/adobe-web/start")?.body).toEqual({ category: "10432", ai: "keep", stopBeforeSubmit: false });
    expect(text("stock-auto-last")).toContain("2 files sent to review");
    expect(byId("stock-adobe-result")).toBeNull(); // no window opens by itself while nobody is there
    await wait(HOUR);
    expect(text("stock-auto-last")).toContain("90 files in review — enough");
    expect(upload).toHaveBeenCalledTimes(1);
    expect(started("start")).toBe(1);
    expect(JSON.stringify(getLogState())).toContain("90 files in review");
  });

  it("uploads nothing while 50 or more are in review, and nothing when Adobe could not be read", async () => {
    looks = [{ inReview: 50, inNew: 0, blocked: null }, { ok: false, code: "auth", reason: "nobody signed in" }];
    await turnOn();
    await wait(HOUR + 5000);
    expect(started("counts")).toBe(2);
    expect(text("stock-auto-last")).toContain("nobody signed in");
    expect(upload).not.toHaveBeenCalled();
  });

  it("waits while the user's own upload runs", async () => {
    uploading = true;
    await turnOn();
    await wait(5 * MIN);
    expect(calls).toEqual([]);
    uploading = false;
    await open();
    await wait(4000);
    expect(started("counts")).toBe(1);
  });

  it("turns itself off, and says why, after three uploads that failed in a row", async () => {
    upload.mockImplementation(async () => ({ files: 0, failed: 2, cancelled: false, reason: "530 Login incorrect" }));
    await turnOn();
    await wait(3 * HOUR);
    expect(upload).toHaveBeenCalledTimes(3);
    expect(text("stock-auto-state")).toBe("Off");
    expect(text("stock-auto-last")).toMatch(/3 failures in a row.*530 Login incorrect/);
  });

  it("stops at once when it is turned off", async () => {
    await turnOn();
    await wait(5000);
    await press("stock-auto-stop");
    await wait(5 * HOUR);
    expect(text("stock-auto-state")).toBe("Off");
    expect(started("start")).toBe(0);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("does the next step now when asked to", async () => {
    await turnOn();
    await wait(5000);
    looks = [{ inReview: 12, inNew: 2, blocked: null }];
    await press("stock-auto-now");
    await wait(6000);
    expect(started("start")).toBe(1);
  });
});

describe("its times", () => {
  it("outside them it neither looks nor uploads; at the beginning it does", async () => {
    vi.setSystemTime(new Date(2027, 0, 8, 12, 0)); // a Friday
    await open();
    await press("stock-auto-open");
    await press("stock-auto-limited");
    expect([(byId("stock-auto-from-day") as HTMLSelectElement).value, (byId("stock-auto-to-time") as HTMLInputElement).value]).toEqual(["1", "23:59"]);
    await press("stock-auto-use-adobe-stock");
    await press("stock-auto-start");
    await wait(10 * HOUR);
    expect(started("counts")).toBe(0);
    expect(text("stock-auto-line")).toContain("Uploads only Monday 21:00 – Thursday 23:59");
    expect((byId("stock-auto-now") as HTMLButtonElement).disabled).toBe(true);
    vi.setSystemTime(new Date(2027, 0, 11, 20, 59));
    await wait(2 * MIN);
    expect(started("counts")).toBe(1);
    expect(upload).toHaveBeenCalledTimes(1);
  });
});

describe("a stock's own settings", () => {
  const box = (stock: AutoStockId) => byId(`stock-auto-use-${stock}`) as HTMLInputElement;

  it("a click on a stock shows its settings and turns nothing on; its checkbox does", async () => {
    await open();
    await press("stock-auto-open");
    expect(byId("stock-auto-settings")!.dataset.stock).toBe("adobe-stock");
    await type("stock-auto-below", "64");
    await press("stock-auto-show-shutterstock");
    expect([byId("stock-auto-settings")!.dataset.stock, box("adobe-stock").checked, box("shutterstock").checked]).toEqual(["shutterstock", false, false]);
    expect((byId("stock-auto-below") as HTMLInputElement).value).toBe("50"); // not Adobe's
    expect([...byId("stock-auto-factory")!.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Other stock"]);
    expect(text("stock-auto-settings")).toMatch(/tab Pending.*tab Not submitted/);
    await press("stock-auto-show-adobe-stock");
    expect((byId("stock-auto-below") as HTMLInputElement).value).toBe("64"); // what was typed stays
  });

  it("Shutterstock has its category and the two ways to work the page, and nothing about AI", async () => {
    await open();
    await press("stock-auto-open");
    await press("stock-auto-use-shutterstock");
    expect((byId("stock-auto-folder") as HTMLSelectElement).value).toBe("ws");
    expect([byId("stock-shutter-category"), byId("stock-shutter-how-vision")].every((el) => el !== null)).toBe(true);
    expect([byId("stock-adobe-ai"), byId("stock-adobe-terms")]).toEqual([null, null]);
    expect(text("stock-auto-dialog")).not.toMatch(/\bAI\b/);
    await press("stock-auto-start");
    expect([getAuto("shutterstock").state.since > 0, getAuto("adobe-stock").state.since]).toEqual([true, 0]);
    expect(getAuto("shutterstock").settings).toMatchObject({ folder: "ws", factoryId: "f2" });
  });

  it("the second stock is added and taken away without touching the clock of the first", async () => {
    looks = [{ inReview: 90, inNew: 0, blocked: null }];
    await turnOn();
    await wait(5000);
    const { nextAt } = getAuto("adobe-stock").state;
    await press("stock-auto-open");
    await press("stock-auto-use-shutterstock");
    await press("stock-auto-start");
    expect([getAuto("adobe-stock").state.nextAt, autoUploadIsOn(), lineOf("shutterstock")]).toEqual([nextAt, true, expect.stringContaining("Shutterstock")]);
    await press("stock-auto-open");
    await press("stock-auto-use-shutterstock");
    await press("stock-auto-start");
    expect([getAuto("adobe-stock").state.nextAt, getAuto("shutterstock").state.since, lineOf("shutterstock")]).toEqual([nextAt, 0, ""]);
  });
});

describe("Shutterstock's circle", () => {
  it("looks, uploads its own factory, waits, submits with category and texts, and looks again", async () => {
    localStorage.setItem("iconSplitter.stockUpload.shutterSubmit.v1", JSON.stringify({ v: 1, category: "Technology", vision: true }));
    shutterLooks = [{ inReview: 9, inNew: 0, blocked: null }, { inReview: 9, inNew: 2, blocked: null }, { inReview: 70, inNew: 0, blocked: null }];
    await turnOn("shutterstock");
    await wait(5000);
    expect(calls.find((c) => c.path === "/shutter-web/counts")?.body).toEqual({ vision: true });
    expect(upload.mock.calls.map(([factory]) => factory.name)).toEqual(["Other stock"]);
    expect(lineOf("shutterstock")).toContain("once they are in tab Not submitted");
    await wait(HOUR + 5000);
    const body = calls.find((c) => c.path === "/shutter-web/start")!.body as Record<string, unknown>;
    expect(body).toMatchObject({ category: "Technology", vision: true, stopBeforeSubmit: false });
    expect((body.files as unknown[]).length).toBeGreaterThan(0);
    expect(lineOf("shutterstock")).toContain("2 files sent to review");
    expect(byId("stock-adobe-result")).toBeNull();
    await wait(HOUR);
    expect(lineOf("shutterstock")).toContain("70 files in review — enough");
    expect([upload.mock.calls.length, started("counts"), started("start")]).toEqual([1, 0, 0]); // nothing at Adobe
    expect(JSON.stringify(getLogState())).toContain("Auto upload · Shutterstock: 70 files in review");
  });

  it("with another folder open it sends nothing and says what it waits for; Adobe goes on", async () => {
    await turnOn("shutterstock", "adobe-stock");
    folder = "other icons";
    await open();
    await wait(10_000);
    expect([started("counts", "shutter"), started("counts")]).toEqual([0, 1]);
    expect(upload.mock.calls.map(([factory]) => factory.name)).toEqual(["Adobe v1"]);
    expect(lineOf("shutterstock")).toContain("Waits for the folder “ws”");
    folder = "ws";
    await open();
    await wait(5000);
    expect(started("counts", "shutter")).toBe(1);
  });

  it("both stocks: one step at a time, both get done", async () => {
    let atWork = 0, most = 0;
    upload.mockImplementation(async (): Promise<FactoryEnd> => {
      most = Math.max(most, atWork += 1);
      await new Promise((done) => { setTimeout(done, 20_000); });
      atWork -= 1;
      return { files: 2, failed: 0, cancelled: false, reason: null };
    });
    await turnOn("adobe-stock", "shutterstock");
    await wait(6500);
    expect(lineOf("shutterstock")).toMatch(/Its turn comes next/);
    await wait(60_000);
    expect([most, upload.mock.calls.map(([factory]) => factory.name).sort()]).toEqual([1, ["Adobe v1", "Other stock"]]);
    expect([getAuto("adobe-stock").state.step, getAuto("shutterstock").state.step]).toEqual(["arrive", "arrive"]);
  });

  it("turned off while its step runs, it ends quietly", async () => {
    upload.mockImplementation(async () => { await new Promise((done) => { setTimeout(done, 5000); }); return { files: 1, failed: 1, cancelled: false, reason: "disk full" }; });
    await turnOn("shutterstock");
    await wait(4000);
    await press("stock-auto-open");
    await press("stock-auto-use-shutterstock");
    await press("stock-auto-start");
    await wait(8000);
    expect(getAuto("shutterstock").state).toMatchObject({ since: 0, last: { err: false, text: expect.stringMatching(/disk full/) } });
    expect(lineOf("shutterstock")).toBe("");
  });
});

describe("123RF's circle", () => {
  it("its window says what every upload agrees to, and that 123RF takes the files out of its FTP folder first", async () => {
    await open();
    await press("stock-auto-open");
    await press("stock-auto-use-123rf");
    expect((byId("stock-auto-folder") as HTMLSelectElement).value).toBe("ws");
    expect((byId("stock-auto-wait") as HTMLInputElement).value).toBe("0.25");
    expect(text("stock-auto-settings")).toMatch(/tab Pending.*FTP folder.*tab Draft/s);
    for (const line of RF123_STATEMENTS) expect(text("stock-rf123-terms")).toContain(line);
    expect(text("stock-rf123-terms")).toMatch(/again and again without asking.*only original, manually created vector artwork/s);
    expect([byId("stock-adobe-ai"), byId("stock-shutter-category")]).toEqual([null, null]);
    expect(calls).toEqual([]);
  });

  it("looks, uploads its own factory, submits a quarter of an hour later with the uploaded names, and looks again", async () => {
    const at = Date.now();
    upload.mockImplementation(async (): Promise<FactoryEnd> => {
      appendStockUploadBatch({
        id: "b", stockId: "123rf", stockName: "123RF", uploadedAt: new Date(at).toISOString(), uploadedCount: 1, failedCount: 0, cancelled: false, rootPath: "",
        files: [{ itemId: "a", fileName: "apple.eps", format: "eps", relPath: null, fullPath: null }],
      });
      return { files: 2, failed: 0, cancelled: false, reason: null };
    });
    rf123Looks = [{ inReview: 9, inNew: 0, blocked: null }, { inReview: 70, inNew: 0, blocked: null }];
    await turnOn("123rf");
    await wait(5000);
    expect(calls.find((c) => c.path === "/rf123-web/counts")?.body).toEqual({});
    expect(upload.mock.calls.map(([factory, plan]) => [factory.name, plan.files])).toEqual([["123 v1", 2]]);
    expect(lineOf("123rf")).toContain("2 files were uploaded; 123RF takes them in, then everything in tab Draft is submitted");
    expect(started("start", "rf123")).toBe(0);
    await wait(15 * MIN + 5000);
    expect(calls.find((c) => c.path === "/rf123-web/start")?.body).toEqual({ sent: [{ name: "apple.eps", at }], due: null, maybe: 0, since: null, stopBeforeSubmit: false });
    expect(started("counts", "rf123")).toBe(1); // no look for files that are in no tab yet
    expect(lineOf("123rf")).toContain("2 files sent to review");
    expect(byId("stock-adobe-result")).toBeNull();
    await wait(HOUR);
    expect(lineOf("123rf")).toContain("70 files in review — enough");
    expect([upload.mock.calls.length, started("counts"), started("counts", "shutter")]).toEqual([1, 0, 0]);
    expect(JSON.stringify(getLogState())).toContain("Auto upload · 123RF: 70 files in review");
  });

  it("goes on after a reload with its own clock, and never repeats the upload", async () => {
    await turnOn("123rf");
    await wait(5000);
    await reload();
    expect(lineOf("123rf")).toContain("On");
    await wait(16 * MIN);
    expect([started("start", "rf123"), upload.mock.calls.length]).toEqual([1, 1]);
  });
});

describe("a reload", () => {
  it("goes on where it was, a minute later, and never repeats the upload", async () => {
    await turnOn();
    await wait(5000);
    await reload();
    expect(text("stock-auto-state")).toBe("On");
    await wait(30 * MIN);
    expect(started("start")).toBe(0);
    looks = [{ inReview: 12, inNew: 2, blocked: null }];
    await wait(31 * MIN);
    expect(started("start")).toBe(1);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("another window of the app sees the change and does nothing itself", async () => {
    await open();
    localStorage.setItem("iconSplitter.stockUpload.autoUpload.v1", JSON.stringify({ v: 1, settings: getAuto("adobe-stock").settings, state: { since: Date.now(), step: "check", nextAt: Date.now() + HOUR, before: 0, sent: 0, looks: 0, fails: 0, last: null } }));
    await act(async () => { window.dispatchEvent(Object.assign(new Event("storage"), { key: "iconSplitter.stockUpload.autoUpload.v1" })); });
    expect(text("stock-auto-state")).toBe("On");
  });
});
