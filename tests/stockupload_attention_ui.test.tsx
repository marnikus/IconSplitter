// @vitest-environment happy-dom
// Adobe needs the person (2026-12-23, user: "if automatic upload has a trouble with passing the log in or … capture. give a
// different warning sound … and warning msg and popup login for user … limit about 30 min"): the warning window over any
// tab of the app, its own sound again and again, the time left, and the buttons — for the sign-in and the human check.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdobeRun } from "../src/stockupload/adoberun";
import StockAdobeProgress from "../src/stockupload/StockAdobeProgress";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";
import { playWarningSound } from "../src/ui/completionSound";

vi.mock("../src/ui/completionSound", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/ui/completionSound")>(), playWarningSound: vi.fn(() => true) }));

const NOW = 1_800_000_000_000, MIN = 60_000;
let host: HTMLDivElement;
let root: Root;
let calls: string[];
let progress: Record<string, unknown>;
let state = "running";
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => byId(id)?.textContent ?? "";
const press = async (id: string) => { await act(async () => { byId(id)!.click(); }); };
const tick = async (ms = 1100) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const waiting = (phase: string, waitUntil: number | null = NOW + 30 * MIN) => ({ phase, waitUntil, submitted: 0, total: 3 });

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW });
  vi.mocked(playWarningSound).mockClear();
  localStorage.clear();
  resetAdobeRun();
  calls = [];
  state = "running";
  progress = waiting("loading", null);
  localStorage.setItem("iconSplitter.stockUpload.adobeRun.v1", JSON.stringify({ runId: "r1", ended: false, auto: true }));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(new URL(String(url)).pathname);
    return new Response(JSON.stringify({ ok: true, run: { runId: "r1", job: "submit", state, progress, result: state === "ended" ? { ok: true, submitted: 3, stuck: [] } : null } }), { status: 200 });
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root.render(<StockAdobeProgress g={{ model: { prefs: { bridgeUrl: "http://127.0.0.1:47391" } } } as unknown as StockUploadApi} />); });
  await tick();
});
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Adobe needs you", () => {
  it("says nothing while the run works by itself", () => {
    expect(byId("stock-attention")).toBeNull();
    expect(playWarningSound).not.toHaveBeenCalled();
  });

  it("warns with its own sound, what to do and the time left, until the person did it", async () => {
    progress = waiting("human");
    await tick();
    expect(text("stock-attention")).toMatch(/human check/);
    expect(text("stock-attention")).toMatch(/last Submit.*by itself/);
    expect(text("stock-attention-left")).toMatch(/^29:5\d$/);
    expect(playWarningSound).toHaveBeenCalledTimes(1);
    await tick(61_000);
    expect(vi.mocked(playWarningSound).mock.calls.length).toBe(3); // again every half minute
    expect(text("stock-attention-left")).toMatch(/^28:5\d$/);
    progress = waiting("confirming", null);
    await tick();
    expect(byId("stock-attention")).toBeNull();
    await tick(61_000);
    expect(playWarningSound).toHaveBeenCalledTimes(3);
  });

  it("tells the sign-in apart, and brings Adobe's window to the front when asked", async () => {
    progress = waiting("sign-in");
    await tick();
    expect(text("stock-attention")).toMatch(/Sign in to Adobe Stock/);
    await press("stock-attention-show");
    expect(calls).toContain("/adobe-web/show");
    expect(byId("stock-attention")).not.toBeNull();
  });

  it("is silent once it is closed, and warns again when Adobe asks again", async () => {
    progress = waiting("sign-in");
    await tick();
    await press("stock-attention-close");
    expect(byId("stock-attention")).toBeNull();
    await tick(61_000);
    expect(playWarningSound).toHaveBeenCalledTimes(1);
    expect(text("stock-adobe-progress-note")).toMatch(/Sign in to Adobe Stock/); // the bar still says it
    progress = waiting("human", NOW + 40 * MIN);
    await tick();
    expect(text("stock-attention")).toMatch(/human check/);
    expect(playWarningSound).toHaveBeenCalledTimes(2);
  });

  it("can cancel the run, and says that this turns Auto upload off", async () => {
    progress = waiting("human");
    await tick();
    expect(text("stock-attention")).toMatch(/Cancel.*turns Auto upload off/);
    await press("stock-attention-cancel");
    expect(calls).toContain("/adobe-web/cancel");
    expect(byId("stock-attention")).toBeNull();
  });
});
