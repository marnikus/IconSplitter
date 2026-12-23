// @vitest-environment happy-dom
// "✕ Adobe declined": the small window with the numbers, how many images back to
// check, the run, the marks it leaves in the upload history and in the list.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLogState, resetLogStore } from "../src/log/logstore";
import { resetAdobeRun } from "../src/stockupload/adoberun";
import { getStockUploadBatches, loadStockUploadBatches, replaceStockUploadBatches, resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import DeclinedBadge from "../src/stockupload/DeclinedBadge";
import StockAdobeProgress from "../src/stockupload/StockAdobeProgress";
import StockDeclinedDialog from "../src/stockupload/StockDeclinedDialog";
import StockUploadHistoryDialog from "../src/stockupload/StockUploadHistoryDialog";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";

const read = (n: number, name: string, cause: number) => ({ id: `80000${n}`, name, date: "2026-12-20T10:10:00.000Z", cause, label: cause === 8 ? "Similar content in our collection" : "Quality Issues" });
const RESULT = { ok: true, checked: 3, total: 340, unread: 0, steps: ["signed-in", "opened"], files: [read(1, "0001-star.eps", 8), read(2, "moon.eps", 9), read(3, "by-hand.eps", 8)] };

let host: HTMLDivElement;
let root: Root;
let calls: Array<{ path: string; body: unknown }>;
let run: Record<string, unknown>;
let startStatus: number;
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const press = async (id: string) => { await act(async () => { byId(id)!.click(); }); };
const tick = async (ms = 1100) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const type = async (id: string, value: string) => {
  const el = byId(id) as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
};
const panel = () => ({
  model: { uploading: false, rootToken: 0, prefs: { bridgeUrl: "http://127.0.0.1:47391" } }, rootRef: { current: null }, closeDialog: vi.fn(), selectIds: vi.fn(),
  visible: [{ id: "id-star" }, { id: "id-sun" }], presetState: { activePresetId: "adobe-stock", presets: [{ id: "adobe-stock", name: "Adobe Stock" }] },
}) as unknown as StockUploadApi;
const show = async (node: React.ReactNode) => { await act(async () => { root.render(node); }); };

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  resetAdobeRun();
  resetLogStore();
  resetStockUploadBatches();
  replaceStockUploadBatches([{ id: "run-a", stockId: "adobe-stock", stockName: "Adobe Stock", uploadedAt: "2026-12-20T10:00:00.000Z", uploadedCount: 3, failedCount: 0, cancelled: false, rootPath: "",
    files: ["star", "moon", "sun"].map((n) => ({ itemId: `id-${n}`, fileName: `${n}.eps`, format: "eps" as const, relPath: null, fullPath: null })) }]);
  calls = [];
  startStatus = 200;
  run = { runId: "r1", job: "declined", state: "running", progress: { phase: "reasons", page: 1, total: 3, checked: 1 }, result: null };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url).replace("http://127.0.0.1:47391", "");
    calls.push({ path, body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
    if (path === "/adobe-web/declined") return new Response(JSON.stringify(startStatus === 200 ? { ok: true, runId: "r1" } : {}), { status: startStatus });
    return new Response(JSON.stringify({ ok: true, run }), { status: 200 });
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

async function check(g = panel()): Promise<void> {
  await show(<><StockDeclinedDialog g={g} /><StockAdobeProgress g={g} /></>);
  await press("stock-declined-start");
  await tick();
}
const finish = async () => { run = { ...run, state: "ended", result: RESULT }; await tick(); };

describe("the window", () => {
  it("shows the numbers of now and asks how many images back to check; opening it starts nothing", async () => {
    await show(<StockDeclinedDialog g={panel()} />);
    expect(byId("stock-declined-uploaded")!.textContent).toContain("3");
    expect(byId("stock-declined-count")!.textContent).toContain("0");
    expect((byId("stock-declined-limit") as HTMLInputElement).value).toBe("100");
    expect(calls).toEqual([]);
  });

  it("checks as many as the user wrote, and remembers the number", async () => {
    await show(<StockDeclinedDialog g={panel()} />);
    await type("stock-declined-limit", "250");
    await press("stock-declined-start");
    expect(calls[0]).toEqual({ path: "/adobe-web/declined", body: { count: 250 } });
    await act(async () => { root.unmount(); });
    root = createRoot(host);
    resetAdobeRun();
    await show(<StockDeclinedDialog g={panel()} />);
    expect((byId("stock-declined-limit") as HTMLInputElement).value).toBe("250");
  });

  it("does not start with no number, and says when the helper is too old for it", async () => {
    await show(<StockDeclinedDialog g={panel()} />);
    await type("stock-declined-limit", "");
    expect(byId("stock-declined-start")!.hasAttribute("disabled")).toBe(true);
    await type("stock-declined-limit", "5");
    startStatus = 404;
    await press("stock-declined-start");
    expect(byId("stock-declined-problem")!.textContent).toMatch(/older than this feature/);
  });
});

describe("the check", () => {
  it("shows its progress, then marks the images and opens the numbers by itself", async () => {
    await check();
    expect(byId("stock-adobe-progress-title")!.textContent).toBe("Checking declined images");
    expect(byId("stock-adobe-progress-file")!.textContent).toContain("1 of 3");
    expect(getStockUploadBatches()[0].files.some((f) => f.declined)).toBe(false);
    await finish();
    expect(getStockUploadBatches()[0].files.map((f) => f.declined?.cause)).toEqual([8, 9, undefined]);
    expect(loadStockUploadBatches()[0].files[0].declined).toMatchObject({ id: "800001", label: "Similar content in our collection" }); // saved
    const text = byId("stock-declined-result")!.textContent!;
    expect(text).toContain("3 images checked of 340 in Adobe’s tab Not accepted");
    expect(byId("stock-declined-result")!.querySelector('[data-testid="stock-declined-count"]')!.textContent).toContain("2");
    expect(byId("stock-declined-result")!.querySelector('[data-testid="stock-declined-reasons"]')!.textContent).toMatch(/1 Technical: quality.*1 Too similar/);
    expect(byId("stock-declined-missing")!.textContent).toContain("by-hand.eps");
    expect(JSON.stringify(getLogState())).not.toContain("by-hand"); // counts only
    await press("stock-declined-result-close");
    expect(byId("stock-declined-result")).toBeNull();
  });

  it("keeps the marks of a check that stopped half-way, and says why it stopped", async () => {
    await check();
    run = { ...run, state: "ended", result: { ...RESULT, ok: false, code: "cancelled", reason: "the Adobe run was cancelled", files: RESULT.files.slice(0, 1), checked: 1 } };
    await tick();
    expect(getStockUploadBatches()[0].files.map((f) => f.declined?.cause)).toEqual([8, undefined, undefined]);
    expect(byId("stock-declined-result")!.textContent).toContain("Cancelled");
  });

  it("is found again after a page reload and marks then", async () => {
    await check();
    await act(async () => { root.unmount(); });
    root = createRoot(host);
    resetAdobeRun();
    await show(<StockAdobeProgress g={panel()} />);
    await tick();
    await finish();
    expect(getStockUploadBatches()[0].files[0].declined?.cause).toBe(8);
  });
});

describe("the marks", () => {
  it("stand in the history, in its run line, and beside the image in the list; the list can select them", async () => {
    await check();
    await finish();
    const g = panel();
    await show(<><StockUploadHistoryDialog g={g} /><DeclinedBadge itemId="id-star" /><DeclinedBadge itemId="id-sun" /></>);
    expect(byId("stock-upload-history-batch-run-a")!.textContent).toContain("2 declined");
    await press("stock-upload-history-batch-run-a");
    const badge = byId("stock-history-file-run-a-0")!.querySelector(".declined")!;
    expect(badge.textContent).toContain("Declined · Too similar");
    expect(badge.getAttribute("title")).toContain("Similar content in our collection");
    expect(byId("stock-history-file-run-a-2")!.querySelector(".declined")).toBeNull();
    expect(byId("stock-declined-id-star")!.textContent).toContain("Too similar");
    expect(byId("stock-declined-id-sun")).toBeNull();
    await show(<StockDeclinedDialog g={g} />);
    await press("stock-declined-select");
    expect(g.selectIds).toHaveBeenCalledWith(["id-star"]); // moon is not in the list now
  });
});
