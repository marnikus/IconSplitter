// @vitest-environment happy-dom
// "Shutterstock submit" in the Upload tab: the window, the start with the texts of the
// open list, the bar and the warning in Shutterstock's words, the result, a page reload.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLogState, resetLogStore } from "../src/log/logstore";
import { ADOBE_RUN_KEY, adobeSlot, beginAdobeRun, resetAdobeRun } from "../src/stockupload/adoberun";
import { SHUTTER_SETTINGS_KEY } from "../src/stockupload/shuttersettings";
import StockAdobeProgress from "../src/stockupload/StockAdobeProgress";
import StockShutterDialog from "../src/stockupload/StockShutterDialog";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";

const LIVE = { phase: "filling", round: 1, page: 1, total: 5, onPage: 5, submitted: 0, ready: 0, filled: 2, stuck: 1, name: "apple.eps", tried: null, waitUntil: null };
const DONE = {
  ok: true, trial: false, submitted: 4, filled: 3, submits: 1, tried: null, unsure: 0, inNew: 1, asked: [], steps: ["signed-in", "opened", "filled", "chosen", "last-ready", "last-sent", "counted"],
  stuck: [{ id: "7", name: "pear.eps", reason: "the open folder has no icon with this file name and accepted metadata" }],
};
const ITEM = {
  id: "apple", stem: "apple", files: { eps: { fileName: "apple.eps" }, raster: null, svg: null, zip: null },
  record: { metadata: { state: "accepted", title: "Red apple on a white table", description: "An icon.", tags: ["apple", "fruit"] } },
};
const FILES = [{ name: "apple.eps", description: "Red apple on a white table", keywords: ["apple", "fruit"] }];

let host: HTMLDivElement;
let root: Root;
let calls: Array<{ path: string; body: unknown }>;
let answer: (path: string) => { status?: number; body: unknown };
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const words = (id: string) => byId(id)!.textContent!;
const press = async (id: string) => { await act(async () => { byId(id)!.click(); }); };
const tick = async (ms = 1100) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const running = (patch: Record<string, unknown>) => () => ({ body: { ok: true, run: { runId: "s1", job: "shutterstock", state: "running", progress: { ...LIVE, ...patch }, result: null } } });
const ended = (patch: Record<string, unknown> = {}) => () => ({ body: { ok: true, run: { runId: "s1", job: "shutterstock", state: "ended", progress: LIVE, result: { ...DONE, ...patch } } } });

const panel = (patch: Record<string, unknown> = {}, model: Record<string, unknown> = {}) => ({
  items: [ITEM], presetState: { presets: [{ id: "shutterstock", template: "shutterstock" }], targetOptions: {} },
  model: { uploading: false, prefs: { bridgeUrl: "http://127.0.0.1:47391", combineTitleDescription: false }, ...model }, closeDialog: vi.fn(), ...patch,
}) as unknown as StockUploadApi;

async function show(g = panel()): Promise<void> {
  await act(async () => { root.render(<><StockShutterDialog g={g} /><StockAdobeProgress g={g} /></>); });
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  resetAdobeRun();
  resetLogStore();
  calls = [];
  answer = (path) => (path.endsWith("/start") ? { body: { ok: true, runId: "s1" } } : running({})());
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url).replace("http://127.0.0.1:47391", "");
    calls.push({ path, body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
    const { status = 200, body } = answer(path);
    return new Response(JSON.stringify(body), { status });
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

describe("the window", () => {
  it("sends nothing by itself, then exactly the shown choices with the texts of the open list", async () => {
    const g = panel();
    await show(g);
    expect(calls).toEqual([]);
    expect(words("stock-shutter-known")).toBe("1");
    const category = byId("stock-shutter-category") as HTMLSelectElement;
    expect(category.value).toBe("Objects");
    await act(async () => { category.value = "Signs/Symbols"; category.dispatchEvent(new Event("change", { bubbles: true })); });
    await press("stock-shutter-trial");
    await press("stock-shutter-start");
    expect(calls[0]).toEqual({ path: "/shutter-web/start", body: { category: "Signs/Symbols", files: FILES, stopBeforeSubmit: true, vision: false } });
    expect(g.closeDialog).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(SHUTTER_SETTINGS_KEY)!)).toEqual({ v: 1, category: "Signs/Symbols", vision: false }); // the test run is not kept
  });

  it("uses title + description when the stock is set so, and reads a damaged choice as the default", async () => {
    localStorage.setItem(SHUTTER_SETTINGS_KEY, '{"category":"Robots"}');
    await show(panel({ presetState: { presets: [{ id: "mine", template: "shutterstock" }], targetOptions: { mine: { combineTitleDescription: true } } } }));
    await press("stock-shutter-start");
    expect(calls[0].body).toEqual({ category: "Objects", files: [{ ...FILES[0], description: "Red apple on a white table. An icon." }], stopBeforeSubmit: false, vision: false });
  });

  it("offers vision as the second way, sends it, says so in the log and remembers it", async () => {
    await show();
    expect((byId("stock-shutter-how-code") as HTMLInputElement).checked).toBe(true);
    await press("stock-shutter-how-vision");
    expect(words("stock-shutter-dialog")).toMatch(/looks at the page like you do/);
    await press("stock-shutter-start");
    expect(calls[0].body).toEqual({ category: "Objects", files: FILES, stopBeforeSubmit: false, vision: true });
    expect(getLogState().entries[0].detail).toMatch(/by vision/);
    expect(JSON.parse(localStorage.getItem(SHUTTER_SETTINGS_KEY)!)).toEqual({ v: 1, category: "Objects", vision: true });
    await act(async () => { root.render(null); });
    await show();
    expect((byId("stock-shutter-how-vision") as HTMLInputElement).checked).toBe(true);
  });

  it.each([
    ["an upload is still sending", panel({}, { uploading: true }), /upload is still sending/],
  ])("does not start while %s", async (_what, g, why) => {
    await show(g);
    expect(byId("stock-shutter-start")!.hasAttribute("disabled")).toBe(true);
    expect(words("stock-shutter-why")).toMatch(why);
  });

  it("starts without an open folder: the files are the ones on Shutterstock's page", async () => {
    await show(panel({ items: [] }));
    expect(words("stock-shutter-dialog")).toMatch(/Selects all files.*sets the category.*presses Submit/s);
    expect(words("stock-shutter-dialog")).toMatch(/No folder has to be open/);
    await press("stock-shutter-start");
    expect(calls[0].body).toEqual({ category: "Objects", files: [], stopBeforeSubmit: false, vision: false });
  });

  it("says plainly when the helper is older than this", async () => {
    answer = () => ({ status: 404, body: { reason: "not found" } });
    await show();
    await press("stock-shutter-start");
    expect(words("stock-shutter-problem")).toMatch(/restart/i);
  });

  it("waits for an Adobe run: one robot at a time", async () => {
    answer = (path) => (path.endsWith("/start") ? { body: { ok: true, runId: "a1" } } : { body: { ok: true, run: { runId: "a1", job: "submit", state: "running", progress: LIVE, result: null } } });
    await show();
    await act(async () => { await beginAdobeRun("http://127.0.0.1:47391", { category: "10432", ai: "keep", stopBeforeSubmit: false }); });
    expect(byId("stock-shutter-start")!.hasAttribute("disabled")).toBe(true);
    await tick();
    expect(words("stock-adobe-progress-title")).toBe("Submitting to Adobe Stock");
    expect(calls.at(-1)!.path).toMatch(/^\/adobe-web\/progress/);
  });
});

describe("the bar, the warning and the result", () => {
  it("speaks of Shutterstock, asks its own routes, and keeps the result", async () => {
    await show();
    await press("stock-shutter-start");
    await tick();
    expect(calls.at(-1)!.path).toBe("/shutter-web/progress?runId=s1");
    expect(words("stock-adobe-progress-title")).toBe("Submitting to Shutterstock");
    expect(words("stock-adobe-progress-header")).toMatch(/Adding title and keywords to a file without them · apple\.eps · round 1 · 5 files on this page · 2 filled in · 1 left out so far/);
    answer = ended();
    await tick();
    expect(words("stock-adobe-progress-header")).toMatch(/Shutterstock · submitted.*4 files submitted · 3 files filled in · 1 file in tab Not submitted/s);
    expect(words("stock-adobe-result")).toMatch(/4 files were sent to review, 1 stayed/);
    expect(words("stock-adobe-result-stayed")).toBe("1 stayed in tab Not submitted, not sent");
    expect(words("stock-adobe-result-reasons")).toMatch(/open folder has no icon.*pear\.eps/);
    expect(document.body.textContent).not.toMatch(/Adobe/);
    expect(getLogState().entries.map((e) => e.action)).toEqual(["shutterstock-run-started", "shutterstock-run-finished"]);
    expect(JSON.stringify(getLogState().entries)).not.toMatch(/pear|apple/);
  });

  it("calls the person with Shutterstock's own question, shows and cancels its window", async () => {
    await show();
    await press("stock-shutter-start");
    answer = running({ phase: "human", name: "Do you own these files?", waitUntil: Date.now() + 1_800_000 });
    await tick();
    expect(words("stock-attention")).toMatch(/Your turn: Shutterstock asks something.*It says: “Do you own these files\?”.*Show the Shutterstock window/s);
    await press("stock-attention-show");
    expect(calls.at(-1)!.path).toBe("/shutter-web/show");
    await press("stock-attention-cancel");
    expect(calls.at(-1)).toEqual({ path: "/shutter-web/cancel", body: { runId: "s1" } });
  });

  it("keeps what Shutterstock asked, so that it can be told later", async () => {
    await show();
    await press("stock-shutter-start");
    answer = ended({ asked: [{ text: "Do you own these files?", buttons: [{ text: "No", handle: "a" }, { text: "Yes", handle: "b" }] }], stuck: [], inNew: 0 });
    await tick();
    expect(words("stock-adobe-result-hint")).toBe("Shutterstock asked: “Do you own these files? [No] [Yes]”.");
  });

  it("shows every step after a test run, without the ones a test does not have", async () => {
    await show();
    await press("stock-shutter-start");
    answer = ended({ trial: true, tried: 4, submitted: 0, submits: 0, inNew: 5, steps: ["signed-in", "opened", "filled", "chosen", "last-ready"] });
    await tick();
    expect(words("stock-adobe-result")).toMatch(/Test passed: every step works/);
    const states = [...document.querySelectorAll("[data-testid^='stock-adobe-step-']")].map((el) => `${el.getAttribute("data-testid")!.slice(17)}:${el.getAttribute("data-state")}`);
    expect(states).toEqual(["signed-in:done", "opened:done", "filled:done", "chosen:done", "last-ready:done"]);
  });

  it("marks the step where a run failed, and says why", async () => {
    await show();
    await press("stock-shutter-start");
    answer = ended({ ok: false, code: "page", reason: "Shutterstock has no category “Robots”", submitted: 0, submits: 0, inNew: 5, stuck: [], steps: ["signed-in", "opened"] });
    await tick();
    expect(byId("stock-adobe-step-filled")!.getAttribute("data-state")).toBe("failed");
    expect(words("stock-adobe-result-reasons")).toMatch(/5 Shutterstock has no category “Robots”/);
  });

  it.each([[false, "running"], [true, "ended"]])("finds its run again after a reload (ended: %s)", async (isEnded, state) => {
    localStorage.setItem(ADOBE_RUN_KEY, JSON.stringify({ runId: "s1", ended: isEnded, auto: false, job: "shutterstock" }));
    answer = isEnded ? ended() : running({});
    await show();
    await tick();
    expect(calls.every((c) => c.path.startsWith("/shutter-web/progress"))).toBe(true);
    expect(adobeSlot.value).toMatchObject({ runId: "s1", job: "shutterstock" });
    expect(adobeSlot.value!.end === null ? "running" : "ended").toBe(state);
  });
});
