// @vitest-environment happy-dom
// ⏱ Auto upload in the Upload tab: the window that turns it on, the line with the
// clock, and the whole circle — look, upload, wait, submit, look again — against a
// stubbed helper. Nothing leaves the test.

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_STOCK_STATE } from "../src/lib/stockupload/presets";
import { getLogState, resetLogStore } from "../src/log/logstore";
import { resetAdobeRun } from "../src/stockupload/adoberun";
import { resetAutoTick } from "../src/stockupload/autodriver";
import { autoUploadIsOn, getAuto, resetAuto } from "../src/stockupload/autostore";
import { putStockFactory, resetStockFactories } from "../src/stockupload/factorystore";
import type { FactoryEnd } from "../src/stockupload/factoryrun";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import StockAdobeProgress from "../src/stockupload/StockAdobeProgress";
import StockAutoDialog from "../src/stockupload/StockAutoDialog";
import StockAutoStrip from "../src/stockupload/StockAutoStrip";
import { useAutoUpload } from "../src/stockupload/useAutoUpload";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";
import { badgesOn, packages } from "./helpers/factoryitems";

const MIN = 60_000, HOUR = 60 * MIN;
let host: HTMLDivElement;
let root: Root;
let calls: Array<{ path: string; body: unknown }>;
let looks: Array<Record<string, unknown>>;
let submitEnd: Record<string, unknown>;
let upload: ReturnType<typeof vi.fn>;
let uploading = false;
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => byId(id)?.textContent ?? "";
const press = async (id: string) => { await act(async () => { byId(id)!.click(); }); };
const wait = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const type = async (id: string, value: string) => {
  const el = byId(id) as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
};
const started = (what: string) => calls.filter((c) => c.path === `/adobe-web/${what}`).length;
const ITEMS = packages("line", 6, { eps: true, jpg: false });
const ROW_BADGES = badgesOn({});

function Tab() {
  const [dialog, setDialog] = useState<string | null>(null);
  const g = {
    model: { uploading, busy: null, rootName: "ws", discovery: { items: ITEMS }, prefs: { bridgeUrl: "http://127.0.0.1:47391", combineTitleDescription: false } },
    items: ITEMS, presetState: DEFAULT_STOCK_STATE, rowBadges: ROW_BADGES, autoUpload: upload,
    openAuto: () => setDialog("auto"), openFactories: () => setDialog("factory"), closeDialog: () => setDialog(null),
  } as unknown as StockUploadApi;
  const mine = useAutoUpload(g);
  return <><StockAutoStrip g={g} mine={mine} />{dialog === "auto" && <StockAutoDialog g={g} />}<StockAdobeProgress g={g} /></>;
}
const open = async () => { await act(async () => { root.render(<Tab />); }); };
const reload = async () => {
  await act(async () => { root.unmount(); });
  resetAdobeRun(); resetAutoTick(); resetAuto(false);
  root = createRoot(host);
  await open();
};
const turnOn = async () => { await open(); await press("stock-auto-open"); await press("stock-auto-start"); };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-23T12:00:00Z") });
  localStorage.clear();
  resetAdobeRun(); resetLogStore(); resetStockFactories(); resetAutoTick(); resetAuto();
  putStockFactory({ id: "f1", stockId: "adobe-stock", name: "Adobe v1", updatedAt: "", lines: [{ id: "l1", count: 2, filter: { ...ALL_STOCK_FILTER } }] });
  putStockFactory({ id: "f2", stockId: "shutterstock", name: "Other stock", updatedAt: "", lines: [{ id: "l2", count: 1, filter: { ...ALL_STOCK_FILTER } }] });
  uploading = false;
  calls = [];
  looks = [{ inReview: 12, inNew: 0, blocked: null }];
  submitEnd = { ok: true, submitted: 2, stuck: [], inNew: 0 };
  upload = vi.fn(async (): Promise<FactoryEnd> => ({ files: 2, failed: 0, cancelled: false, reason: null }));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url).replace("http://127.0.0.1:47391", "");
    calls.push({ path, body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
    const say = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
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
    expect(getAuto().settings).toMatchObject({ factoryId: "f1", times: 3, below: 50, everyH: 1, waitH: 1 });
  });

  it("cannot be turned on with a missing number or without a factory", async () => {
    await open();
    await press("stock-auto-open");
    await type("stock-auto-every", "");
    expect(byId("stock-auto-start")!.hasAttribute("disabled")).toBe(true);
    expect(text("stock-auto-why")).toMatch(/hours/);
    await press("stock-auto-close");
    await act(async () => { resetStockFactories(); });
    await press("stock-auto-open");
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
    localStorage.setItem("iconSplitter.stockUpload.autoUpload.v1", JSON.stringify({ v: 1, settings: getAuto().settings, state: { since: Date.now(), step: "check", nextAt: Date.now() + HOUR, before: 0, sent: 0, looks: 0, fails: 0, last: null } }));
    await act(async () => { window.dispatchEvent(Object.assign(new Event("storage"), { key: "iconSplitter.stockUpload.autoUpload.v1" })); });
    expect(text("stock-auto-state")).toBe("On");
  });
});
