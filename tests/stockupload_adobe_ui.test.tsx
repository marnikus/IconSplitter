// @vitest-environment happy-dom
// "Adobe submit" in the Upload tab: the window (AI answer first, Adobe's own
// statements shown), the start, the live bar with Cancel, the lasting result with
// the files that stayed, a page reload in the middle, and an old or missing helper.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLogState, resetLogStore } from "../src/log/logstore";
import { ADOBE_RUN_KEY, adobeSlot, resetAdobeRun } from "../src/stockupload/adoberun";
import { resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { patchHandmadeMarks, resetHandmadeMarks } from "../src/stockupload/handmadestore";
import StockAdobeDialog from "../src/stockupload/StockAdobeDialog";
import StockAdobeProgress from "../src/stockupload/StockAdobeProgress";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";

const LIVE = { phase: "titles", round: 2, page: 1, total: 230, onPage: 100, submitted: 100, ready: 0, shortened: 3, stuck: 1, name: "0042-apple.eps", tried: null };
const DONE = { ok: true, submitted: 229, shortened: 3, submits: 3, tried: null, unsure: 0, stuck: [{ id: "7", name: "0007-pear.eps", reason: "it has 2 keywords — Adobe wants at least 5" }] };

let host: HTMLDivElement;
let root: Root;
let calls: Array<{ path: string; body: unknown }>;
let answer: (path: string) => { status?: number; body: unknown };
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const press = async (id: string) => { await act(async () => { byId(id)!.click(); }); };
const tick = async (ms = 1100) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

const panel = (uploading = false) => ({
  model: { uploading, prefs: { bridgeUrl: "http://127.0.0.1:47391" } }, items: [], closeDialog: vi.fn(),
}) as unknown as StockUploadApi;

async function show(g = panel()): Promise<void> {
  await act(async () => { root.render(<><StockAdobeDialog g={g} /><StockAdobeProgress g={g} /></>); });
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  resetAdobeRun();
  resetHandmadeMarks();
  resetStockUploadBatches();
  resetLogStore();
  calls = [];
  answer = (path) => (path.startsWith("/adobe-web/start") ? { body: { ok: true, runId: "r1" } }
    : { body: { ok: true, busy: true, run: { runId: "r1", state: "running", progress: LIVE, result: null } } });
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
  it("needs the AI answer first, and shows what is agreed to in the user's name", async () => {
    await show();
    expect(byId("stock-adobe-start")!.hasAttribute("disabled")).toBe(true);
    expect(byId("stock-adobe-why")!.textContent).toMatch(/generative AI/);
    expect(byId("stock-adobe-terms")!.textContent).toContain("I reviewed the submission guidelines and confirm in particular that:");
    expect(byId("stock-adobe-terms")!.textContent).toContain("If my content is AI Generated, I have checked the box declaring so.");
    expect((byId("stock-adobe-category") as HTMLSelectElement).value).toBe("10432");
    await press("stock-adobe-ai-yes");
    expect(byId("stock-adobe-start")!.hasAttribute("disabled")).toBe(false);
    expect(calls).toEqual([]); // opening and answering send nothing
  });

  it("starts with exactly the shown answers and remembers them, except the trial", async () => {
    const g = panel();
    await show(g);
    await press("stock-adobe-ai-no");
    await press("stock-adobe-trial");
    await press("stock-adobe-start");
    expect(calls[0]).toEqual({ path: "/adobe-web/start", body: { category: "10432", ai: "no", stopBeforeSubmit: true } });
    expect(g.closeDialog).toHaveBeenCalledTimes(1); // the bar, with its "sign in" hint, must be seen
    await act(async () => { root.unmount(); });
    root = createRoot(host);
    resetAdobeRun();
    await show();
    expect((byId("stock-adobe-ai-no") as HTMLInputElement).checked).toBe(true);
    expect((byId("stock-adobe-trial") as HTMLInputElement).checked).toBe(false);
  });

  it("tells where to mark files made by hand, and names the marked ones before the start", async () => {
    await show();
    expect(byId("stock-adobe-byhand")!.textContent).toMatch(/Untick “Created with AI”/);
    await act(async () => { patchHandmadeMarks({ a: "apple", b: "pear" }); });
    expect(byId("stock-adobe-byhand")!.textContent).toMatch(/2 files.*made by hand/);
    expect(byId("stock-adobe-byhand-names")!.textContent).toMatch(/apple, pear/);
    expect(byId("stock-adobe-ai")!.textContent).toMatch(/Yes — tick Adobe’s box, but not for the 2 files made by hand/);
    answer = (path) => ({ body: path.startsWith("/adobe-web/start") ? { ok: true, runId: "r1", byHand: 2 } : { ok: true, run: null } });
    await press("stock-adobe-ai-yes");
    await press("stock-adobe-start");
    expect(calls[0].body).toEqual({ category: "10432", ai: "yes", stopBeforeSubmit: false, byHand: ["apple", "pear"] });
    expect(calls).toHaveLength(1);
  });

  it("sends no names with the other two answers: they hold for every file", async () => {
    patchHandmadeMarks({ a: "apple" });
    await show();
    await press("stock-adobe-ai-keep");
    expect(byId("stock-adobe-byhand")!.textContent).toMatch(/not used/);
    await press("stock-adobe-start");
    expect(calls[0].body).toEqual({ category: "10432", ai: "keep", stopBeforeSubmit: false });
  });

  it("stops an older helper at once, which would give every file the box", async () => {
    patchHandmadeMarks({ a: "apple" });
    const g = panel();
    await show(g);
    await press("stock-adobe-ai-yes");
    await press("stock-adobe-start");
    expect(calls.map((c) => c.path)).toEqual(["/adobe-web/start", "/adobe-web/cancel"]);
    expect(calls[1].body).toEqual({ runId: "r1" });
    expect(byId("stock-adobe-problem")!.textContent).toMatch(/older than this feature/);
    expect(byId("stock-adobe-progress-header")).toBeNull();
    expect(g.closeDialog).not.toHaveBeenCalled();
  });

  it("reads a damaged saved answer as not answered", async () => {
    localStorage.setItem("iconSplitter.stockUpload.adobeSubmit.v1", '{"ai":"maybe","category":7}');
    await show();
    expect(byId("stock-adobe-start")!.hasAttribute("disabled")).toBe(true);
    expect((byId("stock-adobe-category") as HTMLSelectElement).value).toBe("10432");
  });

  it("waits while an upload is still sending files", async () => {
    await show(panel(true));
    await press("stock-adobe-ai-yes");
    expect(byId("stock-adobe-start")!.hasAttribute("disabled")).toBe(true);
    expect(byId("stock-adobe-why")!.textContent).toMatch(/upload/i);
  });

  it("says plainly when the helper is old or not running", async () => {
    answer = () => ({ status: 404, body: { reason: "not found" } });
    const g = panel();
    await show(g);
    await press("stock-adobe-ai-yes");
    await press("stock-adobe-start");
    expect(byId("stock-adobe-problem")!.textContent).toMatch(/restart/i);
    expect(g.closeDialog).not.toHaveBeenCalled();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await press("stock-adobe-start");
    expect(byId("stock-adobe-problem")!.textContent).toMatch(/run_ftp_bridge\.bat/);
    expect(byId("stock-adobe-progress-header")).toBeNull();
  });
});

describe("the bar", () => {
  it("follows the run, asks for the person when needed, and keeps the result", async () => {
    await show();
    await press("stock-adobe-ai-yes");
    await press("stock-adobe-start");
    await tick();
    const bar = () => byId("stock-adobe-progress-header")!.textContent!;
    expect(bar()).toMatch(/0042-apple\.eps/);
    expect(bar()).toMatch(/100/);
    answer = () => ({ body: { ok: true, run: { runId: "r1", state: "running", progress: { ...LIVE, phase: "sign-in" }, result: null } } });
    await tick();
    // The small line is cut after ~45 letters: what the person must do stands in the title and, whole, in the note.
    expect(byId("stock-adobe-progress-title")!.textContent).toMatch(/your turn/i);
    expect(byId("stock-adobe-progress-note")!.textContent).toMatch(/Sign in to Adobe Stock in the browser window/);
    answer = () => ({ body: { ok: true, run: { runId: "r1", state: "running", progress: { ...LIVE, phase: "human" }, result: null } } });
    await tick();
    expect(byId("stock-adobe-progress-title")!.textContent).toMatch(/your turn/i);
    expect(byId("stock-adobe-progress-note")!.textContent).toMatch(/human.*browser window/i);
    answer = () => ({ body: { ok: true, run: { runId: "r1", state: "ended", progress: LIVE, result: DONE } } });
    await tick();
    expect(bar()).toMatch(/229 files submitted/);
    expect(getLogState().entries.map((e) => e.action).slice(-2)).toEqual(["adobe-run-started", "adobe-run-finished"]);
    expect(getLogState().entries.at(-1)!.detail).toMatch(/229 files submitted/);
    expect(JSON.stringify(getLogState().entries)).not.toContain("pear"); // counts only, never a file of the account
    expect(byId("stock-adobe-result-reasons")!.textContent).toMatch(/2 keywords.*0007-pear\.eps/);
    const before = calls.length;
    await tick(5000);
    expect(calls.length).toBe(before); // an ended run is not asked about again
    await press("stock-adobe-progress-dismiss");
    expect(byId("stock-adobe-progress-header")).toBeNull();
    expect(localStorage.getItem(ADOBE_RUN_KEY)).toBeNull();
  });

  it("cancels the run by its name and shows the honest end", async () => {
    await show();
    await press("stock-adobe-ai-yes");
    await press("stock-adobe-start");
    await tick();
    await press("stock-adobe-progress-cancel");
    expect(calls.some((c) => c.path === "/adobe-web/cancel" && (c.body as { runId: string }).runId === "r1")).toBe(true);
    answer = () => ({ body: { ok: true, run: { runId: "r1", state: "ended", progress: LIVE, result: { ...DONE, ok: false, code: "cancelled", reason: "x", submitted: 100, unsure: 30 } } } });
    await tick();
    expect(byId("stock-adobe-progress-header")!.textContent).toMatch(/cancelled.*100 files submitted.*30 files.*In review/is);
  });

  it("finds its run again after the page was reloaded", async () => {
    localStorage.setItem(ADOBE_RUN_KEY, JSON.stringify({ runId: "r1", ended: false }));
    await show();
    await tick();
    expect(adobeSlot.value?.runId).toBe("r1");
    expect(byId("stock-adobe-progress-header")).not.toBeNull();
    expect(byId("stock-adobe-start")!.hasAttribute("disabled")).toBe(true);
  });

  /** A run that ended well, its bar still open; then the page is loaded anew. */
  async function endThenReload(after: () => { status?: number; body: unknown }): Promise<void> {
    await show();
    await press("stock-adobe-ai-yes");
    await press("stock-adobe-start");
    answer = () => ({ body: { ok: true, run: { runId: "r1", state: "ended", progress: LIVE, result: DONE } } });
    await tick();
    await act(async () => { root.unmount(); });
    resetAdobeRun();
    answer = after;
    root = createRoot(host);
    await show();
    await tick(30_000);
  }
  const ends = () => getLogState().entries.filter((e) => e.action === "adobe-run-finished").length;

  it("shows a finished run again after a reload, without a second log line", async () => {
    await endThenReload(() => ({ body: { ok: true, run: { runId: "r1", state: "ended", progress: LIVE, result: DONE } } }));
    expect(byId("stock-adobe-progress-header")!.textContent).toMatch(/229 files submitted/);
    expect(ends()).toBe(1);
  });

  it("never turns a finished run into a failure once the helper has forgotten it", async () => {
    await endThenReload(() => ({ body: { ok: true, busy: false, run: null } }));
    expect(byId("stock-adobe-progress-header")).toBeNull();
    expect(ends()).toBe(1);
    expect(localStorage.getItem(ADOBE_RUN_KEY)).toBeNull();
  });

  it("ignores a damaged run name", async () => {
    localStorage.setItem(ADOBE_RUN_KEY, "{oops");
    await show();
    await tick();
    expect(byId("stock-adobe-progress-header")).toBeNull();
    expect(calls).toEqual([]);
  });

  it("follows a run that another tab started", async () => {
    answer = (path) => (path.startsWith("/adobe-web/start") ? { status: 409, body: { ok: false, code: "busy", reason: "already working", runId: "r9" } }
      : { body: { ok: true, run: { runId: "r9", state: "running", progress: LIVE, result: null } } });
    await show();
    await press("stock-adobe-ai-yes");
    await press("stock-adobe-start");
    await tick();
    expect(adobeSlot.value?.runId).toBe("r9");
  });

  it("ends with a clear word when the helper is gone or forgot the run", async () => {
    await show();
    await press("stock-adobe-ai-yes");
    await press("stock-adobe-start");
    answer = () => ({ body: { ok: true, busy: false, run: null } });
    await tick();
    expect(byId("stock-adobe-progress-header")!.textContent).toMatch(/helper was restarted/i);
    expect(byId("stock-adobe-progress-note")!.textContent).toMatch(/helper was restarted.*Look at Adobe Stock/i);
    // Nobody knows how many went: the bar and the log must not say "0 files submitted".
    expect(byId("stock-adobe-progress-header")!.textContent).not.toMatch(/0 files submitted/);
    expect(getLogState().entries.at(-1)!.detail).not.toMatch(/0 files submitted/);
  });
});
