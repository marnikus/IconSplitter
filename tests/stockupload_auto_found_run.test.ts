// @vitest-environment happy-dom
// ⏱ Auto upload and a page that is loaded again while its robot works (live, 2026-12-30: all 48 files were sent to 123RF, nobody
// noted the end of that run, and the submit began again 0.6 seconds later, again and again). The run goes on in the helper;
// the page that finds it takes over its end.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdobeJob } from "../src/lib/stockupload/adobewebclient";
import { getLogState, resetLogStore } from "../src/log/logstore";
import { ADOBE_RUN_KEY, adobeSlot, resetAdobeRun, resumeAdobeRun } from "../src/stockupload/adoberun";
import { autoTick, autoWorking, resetAutoTick } from "../src/stockupload/autodriver";
import { AUTO_OFF, defaultsOf, resumed, type AutoState, type AutoStockId } from "../src/stockupload/automodel";
import { getAuto, resetAuto, setAuto } from "../src/stockupload/autostore";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";

const URL_ = "http://127.0.0.1:47391", MIN = 60_000, HOUR = 60 * MIN;
const g = { model: { uploading: false, busy: null, rootName: "ws", discovery: { items: [] }, prefs: { bridgeUrl: URL_ } }, items: [], presetState: { presets: [] } } as unknown as StockUploadApi;
let calls: string[], state: "running" | "ended", result: Record<string, unknown>;

const isOn = (stock: AutoStockId, patch: Partial<AutoState>) =>
  setAuto({ stock, settings: { ...defaultsOf(stock), folder: "ws", factoryId: "f", everyH: 4 }, state: { ...AUTO_OFF, since: Date.now() - HOUR, nextAt: Date.now() - MIN, ...patch } });
const starts = () => calls.filter((path) => /\/(start|counts)$/.test(path)).length;
/** The page is loaded again: only what is saved is left. */
function reload(stock: AutoStockId, job: AdobeJob, auto = true) {
  localStorage.setItem(ADOBE_RUN_KEY, JSON.stringify({ runId: "r1", ended: false, auto, job }));
  resetAdobeRun(); resetAutoTick(); resetAuto(false);
  setAuto({ ...getAuto(stock), state: resumed(getAuto(stock), Date.now()) });
  resumeAdobeRun(URL_);
}
/** The page's own clock: a tick every second. */
async function wait(ms: number) {
  for (let gone = 0; gone < ms; gone += 1000) { void autoTick(g); await vi.advanceTimersByTimeAsync(1000); }
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-30T15:10:00Z") });
  localStorage.clear();
  resetAdobeRun(); resetAutoTick(); resetAuto(); resetLogStore();
  calls = [];
  state = "running";
  result = { ok: true, submitted: 48, taken: 48, due: 48, stuck: [], inNew: 0, asked: [] };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const path = String(url).replace(URL_, "");
    calls.push(path);
    if (/\/(start|counts)$/.test(path)) return new Response(JSON.stringify({ ok: true, runId: "r2" }));
    const job = path.startsWith("/rf123-web") ? (result.inReview === undefined ? "123rf" : "rf123-counts") : "submit";
    return new Response(JSON.stringify({ ok: true, run: { runId: /runId=(\w+)/.exec(path)![1], job, state, progress: null, result: state === "ended" ? result : null } }));
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("a page loaded again during a run of Auto upload", () => {
  it("takes over the end of its submit: noted, and not begun again", async () => {
    isOn("123rf", { step: "submit", sent: 96 });
    reload("123rf", "123rf");
    await wait(5 * MIN);
    expect([autoWorking(), starts(), getAuto("123rf").state.step]).toEqual(["123rf", 0, "submit"]);
    state = "ended";
    await wait(5000);
    expect(getAuto("123rf").state).toMatchObject({ step: "check", fails: 0, last: { err: false, text: "48 files sent to review" } });
    expect(getAuto("123rf").state.nextAt).toBeGreaterThan(Date.now() + 3 * HOUR);
    expect(JSON.stringify(getLogState())).toContain("Auto upload · 123RF: 48 files sent to review");
    await wait(10 * MIN);
    expect([autoWorking(), starts()]).toEqual([null, 0]);
  });

  it("also when the run had ended before the page was back", async () => {
    state = "ended";
    isOn("123rf", { step: "submit", sent: 96 });
    reload("123rf", "123rf");
    await wait(5 * MIN);
    expect([starts(), getAuto("123rf").state.step, getAuto("123rf").state.last?.text]).toEqual([0, "check", "48 files sent to review"]);
  });

  it("Cancel in its bar turns the stock off, as without a reload", async () => {
    isOn("adobe-stock", { step: "submit", sent: 5 });
    reload("adobe-stock", "submit");
    await wait(3000);
    state = "ended";
    result = { ok: false, code: "cancelled", reason: "the run was cancelled", submitted: 3, stuck: [] };
    await wait(5000);
    expect(getAuto("adobe-stock").state).toMatchObject({ since: 0, last: { text: "Turned off: you pressed Cancel. 3 files had been sent to review" } });
  });

  it("takes over a look for the numbers", async () => {
    result = { ok: true, inReview: 70, inNew: 0, blocked: null };
    isOn("123rf", { step: "check" });
    reload("123rf", "rf123-counts");
    await wait(3000);
    state = "ended";
    await wait(5000);
    expect([starts(), getAuto("123rf").state.last?.text]).toEqual([0, "70 files in review — enough, nothing added"]);
    expect(adobeSlot.value).toBeNull();
  });
});

describe("it does not take over", () => {
  it("a run the user started", async () => {
    isOn("123rf", { step: "submit", sent: 96, nextAt: Date.now() + HOUR });
    reload("123rf", "123rf", false);
    state = "ended";
    await wait(5000);
    expect([getAuto("123rf").state.step, getAuto("123rf").state.last, starts()]).toEqual(["submit", null, 0]);
  });

  it("a run of a stock that is off, or at another step, by now", async () => {
    isOn("123rf", { step: "upload", nextAt: Date.now() + HOUR });
    reload("123rf", "123rf");
    state = "ended";
    await wait(5000);
    expect([getAuto("123rf").state.step, getAuto("123rf").state.last]).toEqual(["upload", null]);
    setAuto({ ...getAuto("123rf"), state: AUTO_OFF });
    reload("123rf", "123rf");
    await wait(5000);
    expect(getAuto("123rf").state).toEqual(AUTO_OFF);
  });
});
