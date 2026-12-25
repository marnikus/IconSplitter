// perf_ui.test.tsx — the performance button and popup (2026-12-25, src/perf/; docs/current/sor/performance.md).
// User: "a popup that shows how overloaded the system was … only my app's tab first, then the whole PC … a graph, to
// understand if some changes make it weaker or stronger". The helper is a stand-in; the design is the one in Figma.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PerfButton, { faceOf } from "../src/perf/PerfButton";
import { appMeter, type PerfView } from "../src/perf/pagemeter";

const MIN = 60_000, HOUR = 60 * MIN, NOW = new Date(2026, 11, 25, 16, 40).getTime();
const LIVE = { cpu: 34, gpu: 61, gmem: 5.2, ram: 41, disk: 8, diskBytes: 12_400_000, temp: 64, watts: 90, app: { cpu: 12, gpu: 22, gmem: 1.6, ram: 1.3 }, overload: null };
const VIEW: PerfView = { status: "on", reason: "", live: LIVE, totals: { gmem: 12, ram: 128 }, freeze: 0.3, click: 48 };
const COLUMNS = ["at", "cpu", "gpu", "gmem", "ram", "disk", "appCpu", "appGpu", "appGmem", "appRam", "freeze", "click", "doing"];
const FROM = NOW - 168 * HOUR, STEP = 30 * MIN;
const row = (i: number, doing = "") => [FROM + i * STEP, 30, i === 100 ? 96 : 40, 5, 40, 8, 12, i === 100 ? 71 : 20, 1.6, 1.3, 2, 110, doing];
const side = (appCpu: number, appRam: number) => ({ cpu: 29, gpu: 38, gmem: 5, ram: 40, disk: 9, appCpu, appGpu: 19, appGmem: 1.9, appRam, freeze: 2.1, click: 120 });
const answer = () => ({
  ok: true, since: new Date(2026, 11, 1).getTime(), paused,
  history: { from: FROM, to: NOW, step: STEP, columns: COLUMNS, rows: [...Array(60).keys()].map((i) => row(i + 60, i === 40 ? "Generate SVG" : "")) },
  overloads: [{ part: "gpu", from: FROM + 100 * STEP, to: FROM + 101 * STEP, byApp: true, load: 96, app: 71 }], week: [{ part: "gpu", from: FROM + 100 * STEP, to: FROM + 101 * STEP, byApp: true, load: 96, app: 71 }],
  jobs: [{ at: NOW - 30 * HOUR, name: "Register icons", items: 200, seconds: 48 }, { at: NOW - HOUR, name: "Register icons", items: 200, seconds: 6.1 }], lastJobs: { "Register icons": { at: NOW - HOUR, items: 200, seconds: 6.1 } },
  updates: [{ at: NOW - 20 * HOUR, version: "b", title: "Base icon registers fast" }, { at: NOW - 50 * HOUR, version: "a", title: "Older" }],
  compare: { mark: asked.at(-1)?.mark ?? NOW - 20 * HOUR, minutes: 900, before: side(15, 1.2), after: side(10, 1.3), jobs: { "Register icons": { before: 48, after: 6.2 } } },
});
let asked: Array<Record<string, unknown>> = [], paused = false, down = false, host: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW }); asked = []; paused = false; down = false;
  vi.spyOn(appMeter, "view").mockReturnValue(VIEW);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    if (down) throw new TypeError("fetch failed");
    if (url.endsWith("/perf/history")) { asked.push(body); return new Response(JSON.stringify(answer())); }
    if (url.endsWith("/perf/pause")) { paused = body.paused === true; return new Response(JSON.stringify({ ok: true, paused })); }
    return new Response("{}", { status: 404 });
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const $ = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => $(id)?.textContent ?? "";
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const click = async (id: string) => { act(() => { $(id)?.click(); }); await settle(); };
async function open() {
  host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host); act(() => { root.render(<PerfButton />); });
  await click("perf-button");
}

describe("the button", () => {
  const said = (view: Partial<PerfView>) => { const f = faceOf({ ...VIEW, ...view }); return [f.tone, f.words.map(([t]) => t).join(" ")]; };
  it("shows the app's load; an overload with its reason; the pause; and that nothing is measured", () => {
    expect(said({})).toEqual(["calm", "App CPU 12% GPU 22%"]);
    expect(said({ live: { ...LIVE, overload: { part: "gpu", load: 97, app: 71, byApp: true } } })).toEqual(["app", "PC overloaded app 71%"]);
    expect(said({ live: { ...LIVE, overload: { part: "gpu", load: 97, app: 18, byApp: false } } })).toEqual(["other", "PC overloaded app only 18%"]);
    expect(said({ live: { ...LIVE, overload: { part: "gpu", load: 97, app: null, byApp: false } } })).toEqual(["other", "PC overloaded"]);
    expect(said({ status: "paused", live: null })).toEqual(["quiet", "Paused"]);
    expect(said({ status: "off", live: null, reason: "x" })).toEqual(["quiet", "Not measured"]);
    expect(said({ status: "starting", live: null })).toEqual(["quiet", "Performance"]);
  });
  it("asks nothing before it is opened", async () => {
    host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host); act(() => { root.render(<PerfButton />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(300_000); });
    expect(asked).toEqual([]);
  });
});

describe("the popup", () => {
  it("answers the three questions first", async () => {
    await open();
    expect(text("perf-answer-now")).toContain("Light loadIt uses 12% of the processor and 22% of the graphics card.");
    expect(text("perf-answer-update")).toContain("It got stronger2 measures are better, 4 are the same, 1 is worse.");
    expect(text("perf-answer-week")).toContain("Overloaded onceThe app caused it: graphics card,");
    expect(text("perf-since")).toBe("Measuring since 1 Dec 2026");
  });

  it("shows the app alone first, then its jobs, then the whole PC", async () => {
    await open();
    expect([...document.querySelectorAll("[data-testid^=perf-row-]")].map((r) => r.getAttribute("data-testid")?.slice(9))).toEqual(
      ["appCpu", "appGpu", "appGmem", "appRam", "freeze", "click", "open-a-folder", "register-icons", "approve-icons", "cpu", "gpu", "gmem", "ram", "disk"]);
    expect(["appCpu", "appRam", "freeze", "click", "register-icons", "approve-icons", "cpu", "ram"].map((id) => text(`perf-value-${id}`))).toEqual(["12%", "1.3 GB", "0.3 s", "48 ms", "6.1 s", "–", "34%", "41 GB"]);
    expect(text("perf-row-gpu")).toContain("22% app, 39% other, 64 °C");
    expect(text("perf-row-register-icons")).toContain("today 15:40, 200 icons");
    expect(text("perf-row-disk")).toContain("12.4 MB each second");
  });

  it("says better or worse for the app, only lower or higher for the PC", async () => {
    await open();
    expect(["appCpu", "appRam", "appGpu", "register-icons", "cpu"].map((id) => text(`perf-change-${id}`))).toEqual(["▲ 33% better", "▼ 8% worse", "– Same", "▲ 87% better", "Same"]);
  });

  it("another time, another update, or all hours: asked again with that choice", async () => {
    await open();
    expect(asked).toEqual([{ hours: 168, used: true, mark: null, points: 336 }]);
    await click("perf-range-24"); await click("perf-used");
    act(() => { const s = $("perf-update") as HTMLSelectElement; s.value = String(NOW - 50 * HOUR); s.dispatchEvent(new Event("change", { bubbles: true })); }); await settle();
    expect(asked.slice(1)).toMatchObject([{ hours: 24, used: true }, { hours: 24, used: false }, { hours: 24, used: false, mark: NOW - 50 * HOUR }]);
    expect(($("perf-update") as HTMLSelectElement).value).toBe(String(NOW - 50 * HOUR));
    await click("perf-close"); await click("perf-button");
    expect($("perf-range-24")?.getAttribute("aria-pressed")).toBe("true"); // opens as it was left
    await click("perf-range-168"); await click("perf-used");
  });

  it("the moment under the mouse is shown in every row, with the job that ran", async () => {
    await open();
    const axis = document.querySelector<HTMLElement>(".perf-axis-time") as HTMLElement;
    axis.getBoundingClientRect = () => ({ left: 100, right: 1100, width: 1000, top: 0, bottom: 40, height: 40, x: 100, y: 0, toJSON: () => "" });
    const move = (x: number) => act(() => { $("perf-table")?.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: x })); });
    move(100 + ((100.5 * STEP) / (NOW - FROM)) * 1000);
    expect(text("perf-moment")).toContain("Generate SVG was running");
    expect($("perf-row-gpu")?.querySelector(".perf-point")?.textContent).toBe("96%71%");
    expect($("perf-row-gpu")?.querySelector(".perf-point .is-over")?.textContent).toBe("96%");
    expect($("perf-row-appRam")?.querySelector(".perf-point")?.textContent).toBe("1.3 GB");
    move(20);
    expect($("perf-moment")).toBeNull();
  });

  it("an overload is drawn in red, and the update as a line through every graph", async () => {
    await open();
    expect($("perf-row-gpu")?.querySelectorAll(".perf-over")).toHaveLength(1);
    expect($("perf-row-cpu")?.querySelectorAll(".perf-over")).toHaveLength(0);
    expect(document.querySelectorAll(".perf-mark")).toHaveLength(14);
  });

  it("the pause is switched here and said", async () => {
    await open(); await click("perf-pause");
    expect(paused).toBe(true);
    expect([text("perf-since"), text("perf-pause")]).toEqual(["Paused", "▶Resume"]);
    await click("perf-pause"); expect(paused).toBe(false);
  });

  it("without the helper it says so, and what to do", async () => {
    down = true; await open();
    expect(text("perf-problem")).toContain("the helper is not running");
    expect($("perf-table")).toBeNull();
  });

  it("asks again once a minute while open, never after it is closed; Escape and the dark area close it", async () => {
    await open(); await act(async () => { await vi.advanceTimersByTimeAsync(2 * MIN); });
    expect(asked).toHaveLength(3);
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect($("perf-dialog")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * MIN); });
    expect(asked).toHaveLength(3);
    await click("perf-button"); await click("perf-dialog"); expect($("perf-dialog")).toBeNull();
  });
});
