// @vitest-environment happy-dom
// "✔ 123RF submit" in the Upload tab: the window with what 123RF's Proceed agrees to, the
// start with the files of the upload history, the bar, the warning and the result.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StockUploadBatch } from "../src/lib/stockupload/batchhistory";
import { RF123_STATEMENTS, rf123DueOf, rf123SentOf } from "../src/lib/stockupload/rf123submit";
import { getLogState, resetLogStore } from "../src/log/logstore";
import { ADOBE_RUN_KEY, adobeSlot, resetAdobeRun } from "../src/stockupload/adoberun";
import { appendStockUploadBatch, getStockUploadBatches, resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { loadRf123Mark, RF123_MARK_KEY } from "../src/stockupload/rf123mark";
import StockAdobeProgress from "../src/stockupload/StockAdobeProgress";
import StockRf123Dialog from "../src/stockupload/StockRf123Dialog";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";

const NOW = Date.parse("2026-12-26T14:00:00.000Z");
const HOUR = 3_600_000;
const LIVE = { phase: "queue", round: 0, page: 1, total: null, onPage: 0, submitted: 0, ready: 0, taken: 9, stuck: 0, name: "", tried: null, waitUntil: null };
const STEPS = ["signed-in", "opened", "vectors", "via-ftp", "queue", "proceed", "arrived", "chosen", "last-ready"];
const DONE = {
  ok: true, trial: false, submitted: 14, taken: 14, submits: 1, tried: null, unsure: 0, inNew: 1, asked: [], steps: [...STEPS, "last-sent", "counted"],
  stuck: [{ id: "author261200019", name: "author261200019", reason: "123RF left it in Draft when it was submitted: look at it there" }],
};

const batch = (id: string, hoursAgo: number, names: string[], stockId = "123rf"): StockUploadBatch => ({
  id, stockId, stockName: stockId, uploadedAt: new Date(NOW - hoursAgo * HOUR).toISOString(), uploadedCount: names.length, failedCount: 0, cancelled: false, rootPath: "D:\\Icons",
  files: names.map((fileName) => ({ itemId: fileName, fileName, format: "eps" as const, relPath: null, fullPath: null })),
});

let host: HTMLDivElement;
let root: Root;
let calls: Array<{ path: string; body: unknown }>;
let answer: (path: string) => { status?: number; body: unknown };
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const words = (id: string) => byId(id)!.textContent!;
const press = async (id: string) => { await act(async () => { byId(id)!.click(); }); };
const tick = async (ms = 1100) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const running = (patch: Record<string, unknown>) => () => ({ body: { ok: true, run: { runId: "r1", job: "123rf", state: "running", progress: { ...LIVE, ...patch }, result: null } } });
const ended = (patch: Record<string, unknown> = {}) => () => ({ body: { ok: true, run: { runId: "r1", job: "123rf", state: "ended", progress: LIVE, result: { ...DONE, ...patch } } } });

const panel = (model: Record<string, unknown> = {}) => ({
  items: [], presetState: { presets: [{ id: "123rf", template: "123rf" }, { id: "adobe", template: "adobe" }], targetOptions: {} },
  model: { uploading: false, prefs: { bridgeUrl: "http://127.0.0.1:47391" }, ...model }, closeDialog: vi.fn(),
}) as unknown as StockUploadApi;

async function show(g = panel()): Promise<void> {
  await act(async () => { root.render(<><StockRf123Dialog g={g} /><StockAdobeProgress g={g} /></>); });
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  localStorage.clear();
  resetAdobeRun();
  resetLogStore();
  resetStockUploadBatches();
  calls = [];
  answer = (path) => (path.endsWith("/start") ? { body: { ok: true, runId: "r1" } } : running({})());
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

describe("the files to check 123RF's list against", () => {
  it("are those of the last two weeks that went to 123RF, with their time", () => {
    const batches = [batch("a", 24 * 20, ["old.eps"]), batch("b", 5, ["0001-Apple.eps", "0001-Apple.jpg"]), batch("c", 4, ["pear.eps"], "adobe"), batch("d", 3, ["plum.eps"], "my-123rf")];
    expect(rf123SentOf(batches, new Set(["123rf", "my-123rf"]), NOW)).toEqual([
      { name: "0001-Apple.eps", at: NOW - 5 * HOUR }, { name: "0001-Apple.jpg", at: NOW - 5 * HOUR }, { name: "plum.eps", at: NOW - 3 * HOUR },
    ]);
  });
});

describe("how many of them are not submitted yet", () => {
  const SENT = [...["a.eps", "a.jpg", "b.eps"].map((name) => ({ name, at: 10 })), ...["0001-c.eps", "0001-c.jpg", "0002-c.eps"].map((name) => ({ name, at: 20 }))];

  it("counts icons, not files: those uploaded after the last submit, and those left over from it", () => {
    expect(rf123DueOf(SENT, { at: 10, left: 1, maybe: 0 })).toBe(3);
    expect(rf123DueOf(SENT, { at: 20, left: 0, maybe: 0 })).toBe(0);
  });

  it("is not known before the first submit", () => { expect(rf123DueOf(SENT, null)).toBeNull(); });

  it.each(["", "{", "{}", '{"v":1,"at":"x","left":0,"maybe":0}', '{"v":1,"at":5,"left":-1,"maybe":0}', '{"v":1,"at":5,"left":0}'])("a damaged note counts as none: %s", (text) => {
    localStorage.setItem(RF123_MARK_KEY, text);
    expect(loadRf123Mark()).toBeNull();
  });
});

describe("the window", () => {
  it("says what it does and what you agree to, sends nothing by itself, then the files of the history", async () => {
    appendStockUploadBatch(batch("b", 5, ["apple.eps", "apple.jpg"]));
    const g = panel();
    await show(g);
    expect(calls).toEqual([]);
    expect(words("stock-rf123-dialog")).toMatch(/Upload content → Vectors → Commercial → Upload via FTP.*Proceed.*1–3 minutes.*Selects all files.*Submit/s);
    for (const line of RF123_STATEMENTS) expect(words("stock-rf123-terms")).toContain(line);
    expect(words("stock-rf123-terms")).toMatch(/only original, manually created vector artwork/);
    await press("stock-rf123-start");
    expect(calls[0]).toEqual({ path: "/rf123-web/start", body: { sent: [{ name: "apple.eps", at: NOW - 5 * HOUR }, { name: "apple.jpg", at: NOW - 5 * HOUR }], due: null, maybe: 0, since: null, stopBeforeSubmit: false } });
    expect(g.closeDialog).toHaveBeenCalledTimes(1);
  });

  it("tells the robot how many files were uploaded since the last submit, so that it may leave FTP out", async () => {
    localStorage.setItem(RF123_MARK_KEY, JSON.stringify({ v: 1, at: NOW - 6 * HOUR, left: 1, maybe: 2 }));
    appendStockUploadBatch(batch("a", 7, ["old.eps"]));
    appendStockUploadBatch(batch("b", 5, ["apple.eps", "apple.jpg", "pear.eps"]));
    await show();
    expect(words("stock-rf123-dialog")).toMatch(/all files uploaded from here are there already.*leaves out steps 3–5.*FTP folder is empty.*back to.*Draft/s);
    await press("stock-rf123-start");
    expect(calls[0].body).toMatchObject({ due: 3, maybe: 2, since: NOW - 6 * HOUR });
  });

  it("makes a test run when it is ticked", async () => {
    await show();
    await press("stock-rf123-trial");
    expect(words("stock-rf123-start")).toMatch(/test run/);
    await press("stock-rf123-start");
    expect(calls[0].body).toEqual({ sent: [], due: null, maybe: 0, since: null, stopBeforeSubmit: true });
    expect(getLogState().entries[0]).toMatchObject({ action: "123rf-run-started", detail: expect.stringMatching(/test run/) });
  });

  it("does not start while an upload is still sending, and says when the helper is too old", async () => {
    await show(panel({ uploading: true }));
    expect(byId("stock-rf123-start")!.hasAttribute("disabled")).toBe(true);
    expect(words("stock-rf123-why")).toMatch(/upload is still sending/);
    answer = () => ({ status: 404, body: { reason: "not found" } });
    await show();
    await press("stock-rf123-start");
    expect(words("stock-rf123-problem")).toMatch(/restart/i);
  });
});

describe("the bar, the warning and the result", () => {
  const begin = async () => { await show(); await press("stock-rf123-start"); };

  it("speaks of 123RF, asks its own routes, tells how many files were taken in, and keeps the result", async () => {
    await begin();
    await tick();
    expect(calls.at(-1)!.path).toBe("/rf123-web/progress?runId=r1");
    expect(words("stock-adobe-progress-title")).toBe("Submitting to 123RF");
    expect(words("stock-adobe-progress-header")).toMatch(/Checking 123RF’s list of files · 9 taken in from FTP/);
    answer = running({ phase: "arriving", name: "3 of 14", taken: 14 });
    await tick();
    expect(words("stock-adobe-progress-header")).toMatch(/Waiting for the files in tab Draft.*3 of 14/);
    answer = ended();
    await tick();
    expect(words("stock-adobe-result")).toMatch(/14 files were sent to review, 1 stayed/);
    expect(words("stock-adobe-result-taken")).toBe("14 taken in from FTP");
    expect(words("stock-adobe-result-stayed")).toBe("1 stayed in tab Draft, not sent");
    expect(words("stock-adobe-result-reasons")).toMatch(/123RF left it in Draft.*author261200019/);
    expect(document.body.textContent).not.toMatch(/Adobe|Shutterstock/);
    expect(getLogState().entries.map((e) => e.action)).toEqual(["123rf-run-started", "123rf-run-finished"]);
    expect(JSON.stringify(getLogState().entries)).not.toMatch(/author2612/);
  });

  it("says that all uploaded files went when the numbers are the same, and remembers it for the next submit", async () => {
    await begin();
    answer = ended({ taken: 0, due: 14, inNew: 0, stuck: [], steps: ["signed-in", "opened", "chosen", "last-ready", "last-sent", "counted"], settled: { at: NOW, left: 0, maybe: 0 } });
    await tick();
    expect(words("stock-adobe-result-due")).toBe("14 uploaded from here since the last submit");
    expect(words("stock-adobe-result-sent")).toBe("14 sent to review");
    expect(byId("stock-adobe-result-taken")).toBeNull(); // FTP was not needed
    expect(words("stock-adobe-result")).toMatch(/All 14 files uploaded from here are submitted/);
    expect(loadRf123Mark()).toEqual({ at: NOW, left: 0, maybe: 0 });
  });

  it.each([[{ settled: null }], [{}], [{ settled: { at: "x", left: 1, maybe: 0 } }]])("keeps what it remembered when the run says nothing about it: %j", async (patch) => {
    localStorage.setItem(RF123_MARK_KEY, JSON.stringify({ v: 1, at: 5, left: 3, maybe: 0 }));
    await begin();
    answer = ended(patch);
    await tick();
    expect(loadRf123Mark()).toEqual({ at: 5, left: 3, maybe: 0 });
    expect(byId("stock-adobe-result-due")).toBeNull();
  });

  it("a file 123RF calls unsuccessful is marked for a second attempt: said here, and not among the uploaded files (user, 2026-12-30)", async () => {
    appendStockUploadBatch(batch("b", 5, ["apple.eps", "pear.eps"]));
    await begin();
    const queue = { id: "ftp:0001-pear", name: "0001-pear", reason: "123RF lists it under “Upload unsuccessful” and still works on it: “Vector is in process queue now.”", away: true, unsuccessful: "queue" };
    answer = ended({ submitted: 1, taken: 2, due: 2, inNew: 0, stuck: [queue], settled: { at: NOW, left: 0, maybe: 1 } });
    await tick();
    expect(words("stock-adobe-result-reasons")).toMatch(/1 123RF lists it under “Upload unsuccessful”.*0001-pear/);
    expect(words("stock-adobe-result-second")).toMatch(/↻ 1 icon is marked for a second attempt: .*not counted as uploaded to 123RF.*press ✔ 123RF submit once more/);
    expect(getStockUploadBatches()[0]).toMatchObject({ uploadedCount: 1, files: [{ fileName: "apple.eps" }], secondTry: [{ fileName: "pear.eps" }] });
    expect(getLogState().entries.find((e) => e.action === "123rf-run-finished")!.detail).toMatch(/1 marked for a second attempt/);
    await press("stock-adobe-result-close");
    answer = (path) => (path.endsWith("/start") ? { body: { ok: true, runId: "r2" } } : running({})());
    await press("stock-rf123-start"); // the next submit does not wait for it as if it had been uploaded
    expect(calls.filter((c) => c.path.endsWith("/start")).at(-1)!.body).toMatchObject({ sent: [{ name: "apple.eps" }], due: 0, maybe: 1 });
  });

  it("all of this upload was sent: that is what it says, whatever 123RF still lists of an earlier one (user, 2026-12-30)", async () => {
    appendStockUploadBatch(batch("b", 5, ["apple.eps"]));
    await begin();
    answer = ended({ submitted: 48, taken: 48, due: 48, inNew: 0, stuck: [], leftover: [{ name: "0050-fig", why: "in work", unsuccessful: "queue" }, { name: "", why: "x" }, 5], settled: { at: NOW, left: 0, maybe: 1 } });
    await tick();
    expect(words("stock-adobe-result")).toMatch(/48 sent to review.*All 48 files uploaded from here are submitted/);
    expect([byId("stock-adobe-result-reasons"), byId("stock-adobe-result-second")]).toEqual([null, null]);
  });

  it("shows no such line when nothing was marked", async () => {
    await begin();
    answer = ended();
    await tick();
    expect(byId("stock-adobe-result-second")).toBeNull();
  });

  it("names files that FTP did not give, apart from those in Draft", async () => {
    await begin();
    answer = ended({ ok: false, code: "page", reason: "123RF’s Submit button cannot be pressed", submitted: 0, submits: 0, inNew: 5, steps: STEPS.slice(0, 8),
      stuck: [{ id: "ftp:pear.eps", name: "pear.eps", reason: "it is not in 123RF’s list", away: true }] });
    await tick();
    expect(words("stock-adobe-result-reasons")).toMatch(/5 123RF’s Submit button cannot be pressed.*1 it is not in 123RF’s list.*pear\.eps/s);
    expect(byId("stock-adobe-step-last-ready")!.getAttribute("data-state")).toBe("failed");
  });

  it("shows every step after a test run, also the ones an empty FTP folder does not need", async () => {
    await begin();
    answer = ended({ trial: true, tried: 3, submitted: 0, submits: 0, taken: 0, inNew: 3, stuck: [], steps: ["signed-in", "opened", "vectors", "via-ftp", "chosen", "last-ready"] });
    await tick();
    expect(words("stock-adobe-result")).toMatch(/Test passed: every step works/);
    const states = [...document.querySelectorAll("[data-testid^='stock-adobe-step-']")].map((el) => `${el.getAttribute("data-testid")!.slice(17)}:${el.getAttribute("data-state")}`);
    expect(states).toEqual(["signed-in:done", "opened:done", "vectors:done", "via-ftp:done", "queue:skipped", "proceed:skipped", "arrived:skipped", "chosen:done", "last-ready:done"]);
    expect(words("stock-adobe-step-queue")).toMatch(/FTP folder was empty/);
  });

  it("calls the person with 123RF's own question, shows and cancels its window", async () => {
    await begin();
    answer = running({ phase: "human", name: "Do you own these files?", waitUntil: NOW + 1_800_000 });
    await tick();
    expect(words("stock-attention")).toMatch(/Your turn: 123RF asks something.*It says: “Do you own these files\?”.*Show the 123RF window/s);
    await press("stock-attention-show");
    expect(calls.at(-1)!.path).toBe("/rf123-web/show");
    await press("stock-attention-cancel");
    expect(calls.at(-1)).toEqual({ path: "/rf123-web/cancel", body: { runId: "r1" } });
  });

  it.each([[false, "running"], [true, "ended"]])("finds its run again after a reload (ended: %s)", async (isEnded, state) => {
    localStorage.setItem(ADOBE_RUN_KEY, JSON.stringify({ runId: "r1", ended: isEnded, auto: false, job: "123rf" }));
    answer = isEnded ? ended() : running({});
    await show();
    await tick();
    expect(calls.every((c) => c.path.startsWith("/rf123-web/progress"))).toBe(true);
    expect(adobeSlot.value).toMatchObject({ runId: "r1", job: "123rf" });
    expect(adobeSlot.value!.end === null ? "running" : "ended").toBe(state);
  });
});
