// @vitest-environment happy-dom
// The window at the end of an Adobe run: how many files went to review, how many
// stayed in tab New and why; after a test run also whether every step worked.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdobeEnd } from "../src/lib/stockupload/adobewebclient";
import { resultOf } from "../src/stockupload/adoberesult";
import { ADOBE_RUN_KEY, beginAdobeRun, resetAdobeRun } from "../src/stockupload/adoberun";
import StockAdobeProgress from "../src/stockupload/StockAdobeProgress";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";

const ALL = ["signed-in", "opened", "answers", "titles", "saved", "submit", "terms", "chosen", "last-ready", "last-sent", "counted"];
const END: AdobeEnd = { ok: true, code: "", reason: "", submitted: 129, shortened: 2, submits: 2, tried: null, unsure: 0, stuck: [], trial: false, steps: ALL, inNew: 0, byHand: null };
const LEFT = [
  { id: "7", name: "0007-pear.eps", reason: "it has 2 keywords — Adobe wants at least 5" }, { id: "8", name: "0008-plum.eps", reason: "it has 2 keywords — Adobe wants at least 5" },
  { id: "9", name: "", reason: "it has no title" },
];
const TEST: AdobeEnd = { ...END, trial: true, submitted: 0, submits: 0, tried: 3, inNew: 3, steps: ALL.slice(0, 9) };
const numbers = (end: AdobeEnd) => Object.fromEntries(resultOf(end).numbers.map((n) => [n.key, n.value]));
const why = (end: AdobeEnd) => resultOf(end).reasons.map((r) => `${r.count} ${r.reason}`);
const steps = (end: AdobeEnd) => Object.fromEntries((resultOf(end).steps ?? []).map((s) => [s.step, s.state]));

describe("how many went, how many stayed", () => {
  it("counts a run that sent everything", () => {
    expect(resultOf(END)).toMatchObject({ good: true, title: "129 files were sent to review", reasons: [], steps: null });
    expect(numbers(END)).toEqual({ sent: "129", stayed: "0" });
  });

  it("groups the files that stayed by their reason, with names", () => {
    const end = { ...END, stuck: LEFT, inNew: 3 };
    expect(numbers(end)).toEqual({ sent: "129", stayed: "3" });
    expect(why(end)).toEqual(["2 it has 2 keywords — Adobe wants at least 5", "1 it has no title"]);
    expect(resultOf(end).reasons[0].names).toEqual(["0007-pear.eps", "0008-plum.eps"]);
    expect(resultOf(end).good).toBe(false); // something still waits for the user
  });

  it("names the upload limit for the files that Adobe did not take any more", () => {
    const end = { ...END, ok: false, code: "limit", reason: "Adobe’s submission limit is reached: come back next week", submitted: 150, stuck: LEFT, inNew: 80 };
    expect(resultOf(end).title).toBe("Adobe’s limit is reached: 150 files were sent, 80 stayed");
    expect(why(end)[0]).toBe("77 Adobe’s submission limit is reached: come back next week");
    expect(why(end)).toHaveLength(3);
  });

  it("gives the unsolved error as the reason for the files it did not get to", () => {
    const end = { ...END, ok: false, code: "page", reason: "Adobe’s Submit window did not answer in time — nothing was sent", submitted: 100, inNew: 130 };
    expect(numbers(end)).toEqual({ sent: "100", stayed: "130" });
    expect(why(end)).toEqual(["130 Adobe’s Submit window did not answer in time — nothing was sent"]);
  });

  it("admits what nobody can know", () => {
    const end = { ...END, ok: false, code: "browser", reason: "the browser window was closed", submitted: 100, unsure: 30, inNew: null };
    expect(numbers(end)).toEqual({ sent: "at least 100", stayed: "not known" });
    expect(resultOf(end).hint).toMatch(/30 files.*In review/);
    expect(numbers({ ...END, ok: false, code: "lost", submitted: 0, steps: null, inNew: null })).toEqual({ sent: "not known", stayed: "not known" });
  });

  it("says that an empty tab was empty", () => {
    expect(resultOf({ ...END, submitted: 0, submits: 0 })).toMatchObject({ good: true, title: "Tab New is empty: there was nothing to send" });
  });
});

describe("files made by hand", () => {
  it("are counted and named; without a mark there is no word about them", () => {
    expect(resultOf(END).byHand).toBeNull();
    const byHand = [{ id: "1", name: "0001-apple.eps" }, { id: "2", name: "0002-pear.eps" }];
    expect(resultOf({ ...END, byHand }).byHand).toEqual({ text: "2 files made by hand: Adobe’s AI box is off for them, on for all others", names: ["0001-apple.eps", "0002-pear.eps"] });
    expect(resultOf({ ...TEST, byHand: [] }).byHand).toEqual({ text: "None of the files it looked at is marked as made by hand: Adobe’s AI box is on for all of them", names: [] });
  });
});

describe("the test run", () => {
  it("confirms every step, and that nothing was sent", () => {
    const r = resultOf(TEST);
    expect(r).toMatchObject({ good: true, title: "Test passed: every step works" });
    expect(numbers(TEST)).toEqual({ ready: "3", sent: "0", stayed: "3" });
    expect(steps(TEST)).toMatchObject({ "signed-in": "done", titles: "done", human: "skipped", chosen: "done", "last-ready": "done" });
    expect(steps(TEST)).not.toHaveProperty("last-sent"); // it was never meant to be pressed
    expect(r.steps!.at(-1)!.text).toMatch(/not pressed/);
  });

  it("does not pass without a ready file, on an empty tab, or when it stopped", () => {
    const none = { ...TEST, tried: null, stuck: LEFT, steps: ALL.slice(0, 5) };
    expect(resultOf(none)).toMatchObject({ good: false, title: "Test not finished: no file was ready to submit" });
    expect(steps(none)).toMatchObject({ saved: "done", submit: "open", "last-ready": "open" });
    expect(resultOf({ ...TEST, tried: null, inNew: 0, steps: ALL.slice(0, 2) })).toMatchObject({ good: false, title: "Test not finished: tab New is empty" });
    const dead = { ...TEST, ok: false, code: "page", reason: "the last Submit button stayed off", tried: null, steps: ALL.slice(0, 8) };
    expect(resultOf(dead)).toMatchObject({ good: false, title: "Test failed at one step" });
    expect(steps(dead)).toMatchObject({ chosen: "done", "last-ready": "failed" });
  });

  it("shows where it stopped: sign-in, human check, limit", () => {
    const at = (code: string, done: string[]) => steps({ ...TEST, ok: false, code, reason: "x", tried: null, steps: done });
    expect(at("auth", [])).toMatchObject({ "signed-in": "failed", opened: "open" });
    expect(at("human", ALL.slice(0, 7))).toMatchObject({ human: "failed", chosen: "open" });
    expect(Object.values(at("limit", ALL.slice(0, 2)))).not.toContain("failed");
    expect(Object.values(at("cancelled", ALL.slice(0, 4)))).not.toContain("failed");
  });

  it("says when only one page of a long list was tested", () => {
    const end = { ...TEST, tried: 98, stuck: LEFT.slice(0, 2), inNew: 230 };
    expect(why(end)).toEqual(["2 it has 2 keywords — Adobe wants at least 5", "130 not tested: a test run checks one page (100 files) only"]);
  });

  it("shows no list for an old helper that does not tell its steps", () => {
    expect(resultOf({ ...TEST, steps: null }).steps).toBeNull();
  });
});

describe("the window", () => {
  let host: HTMLDivElement;
  let root: Root;
  let run: unknown;
  const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const press = async (id: string) => { await act(async () => { byId(id)!.click(); }); };
  const tick = async (ms = 1100) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  const g = { model: { prefs: { bridgeUrl: "http://127.0.0.1:47391" } } } as unknown as StockUploadApi;
  const mount = async () => { root = createRoot(host); await act(async () => { root.render(<StockAdobeProgress g={g} />); }); };

  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    resetAdobeRun();
    run = { runId: "r1", state: "ended", progress: null, result: { ...END, stuck: LEFT, inNew: 3, byHand: [{ id: "4", name: "0004-fig.eps" }] } };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes("/start") ? { ok: true, runId: "r1" } : { ok: true, run }))));
    host = document.createElement("div");
    host.hidden = true; // the Upload tab while another tab is open
    document.body.append(host);
    await mount();
  });
  afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("opens by itself at the end, outside the hidden Upload tab, and opens again from the bar", async () => {
    await act(async () => { await beginAdobeRun("http://127.0.0.1:47391", { category: "10432", ai: "yes", stopBeforeSubmit: false }); });
    expect(byId("stock-adobe-result")).toBeNull();
    await tick();
    expect(host.contains(byId("stock-adobe-result"))).toBe(false);
    expect(byId("stock-adobe-result-sent")!.textContent).toMatch(/129/);
    expect(byId("stock-adobe-result-stayed")!.textContent).toMatch(/3/);
    expect(byId("stock-adobe-result-reasons")!.textContent).toMatch(/0007-pear\.eps/);
    expect(byId("stock-adobe-result-byhand")!.textContent).toMatch(/1 file made by hand.*0004-fig\.eps/);
    await press("stock-adobe-result-close");
    expect(byId("stock-adobe-result")).toBeNull();
    expect(byId("stock-adobe-progress-header")).not.toBeNull(); // the bar stays until its ✕
    await press("stock-adobe-progress-review");
    expect(byId("stock-adobe-result")).not.toBeNull();
  });

  it("does not open again by itself after a page reload", async () => {
    localStorage.setItem(ADOBE_RUN_KEY, JSON.stringify({ runId: "r1", ended: true }));
    await act(async () => { root.unmount(); });
    resetAdobeRun();
    await mount();
    await tick();
    expect(byId("stock-adobe-progress-header")).not.toBeNull();
    expect(byId("stock-adobe-result")).toBeNull();
  });

  it("closes with Escape", async () => {
    await act(async () => { await beginAdobeRun("http://127.0.0.1:47391", { category: "10432", ai: "yes", stopBeforeSubmit: true }); });
    await tick();
    await act(async () => { byId("stock-adobe-result")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(byId("stock-adobe-result")).toBeNull();
  });
});
