// perf_page.test.ts — what the page itself measures and reports (2026-12-25, src/perf/; docs/current/sor/performance.md).
// User: "make sure no performance issue after adding this feature": nothing runs between two reports, a hidden page
// speaks once a minute, and a helper that is not there is asked once a minute only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPageMeter, type PageMeter } from "../src/perf/pagemeter";
import { jobDone, pageWork, workRuns } from "../src/perf/pagework";
import { TAB_PATTERN, workPattern } from "../src/perf/findtab";
import { beginRegister } from "../src/svg/registerprogress";
import type { SvgRefs } from "../src/svg/types";

const LIVE = { cpu: 34, gpu: 61, gmem: 5.2, ram: 41, disk: 8, diskBytes: 1000, temp: 64, watts: 90, app: { cpu: 12, gpu: 22, gmem: 1.6, ram: 1.3 }, overload: null };
type Sent = { route: string; body: Record<string, unknown> };
let sent: Sent[] = [], answer: Record<string, unknown> | null, visible = true, meter: PageMeter;
const finds = vi.fn(async () => true);
beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  sent = []; visible = true; answer = { paused: false, known: true, live: LIVE, totals: { gmem: 12, ram: 128 } }; finds.mockClear();
  pageWork.take(); pageWork.clear();
  meter = createPageMeter({ page: "p1", visible: () => visible, find: finds, ask: async (route, body) => { sent.push({ route, body: body as Record<string, unknown> }); return answer === null ? { ok: false, reason: "the helper is not running" } : { ok: true, value: answer as never }; } });
});
afterEach(() => { meter.stop(); vi.useRealTimers(); });
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("the page's report", () => {
  it("every 10 s while seen, every 5 s while the popup is open, once a minute while hidden", async () => {
    meter.start(); await pass(60_000);
    expect(sent.length).toBe(6);
    meter.watch(true); await pass(0);
    expect(sent.length).toBe(7); // asked at once when the popup opens
    await pass(30_000); expect(sent.length).toBe(13);
    meter.watch(false); visible = false; await pass(5000); sent = []; await pass(300_000);
    expect(sent.length).toBe(5);
    expect(sent[0].body.front).toBe(false);
  });

  it("tells the helper at once when the page is shown or hidden", async () => {
    meter.start(); await pass(12_000); const before = sent.length;
    visible = false; meter.turned(); await pass(0);
    expect(sent.length).toBe(before + 1);
    expect(sent.at(-1)?.body.front).toBe(false);
  });

  it("says goodbye once when it is closed or loaded again, and nothing after it; Back starts it again", async () => {
    meter.start(); await pass(12_000); sent = [];
    meter.leave(); visible = false; meter.turned(); await pass(120_000);
    expect(sent).toEqual([{ route: "/perf/left", body: { page: "p1" } }]);
    visible = true; meter.start(); await pass(10_000);
    expect(sent.at(-1)).toMatchObject({ route: "/perf/beat", body: { front: true } });
  });

  it("holds the freezes, the clicks and the finished jobs since the last one — each told once", async () => {
    pageWork.freeze(120); pageWork.freeze(80); pageWork.click(40); jobDone("Approve icons", 40, 1000);
    meter.start(); await pass(10_000);
    expect(sent[0].body).toMatchObject({ page: "p1", front: true, freezeMs: 200, clicks: 1, clickMs: 40, jobs: [{ name: "Approve icons", items: 40, ms: 1000 }] });
    await pass(10_000);
    expect(sent[1].body).toMatchObject({ freezeMs: 0, clicks: 0, jobs: [] });
  });

  it("a time counts as used when somebody works in the app, or a job of the app runs", async () => {
    meter.start(); await pass(10_000);
    expect(sent[0].body.used).toBe(false);
    pageWork.touched(); await pass(10_000);
    expect(sent[1].body.used).toBe(true);
    await pass(150_000);
    expect(sent.at(-1)?.body.used).toBe(false);
    const end = workRuns("svg"); await pass(10_000);
    expect(sent.at(-1)?.body).toMatchObject({ used: true, doing: "Generate SVG" });
    end(); end(); await pass(10_000);
    expect(sent.at(-1)?.body).toMatchObject({ used: false, doing: "" });
  });
});

describe("what the button shows", () => {
  it("the load, the pause, or why nothing is measured", async () => {
    expect(meter.view().status).toBe("starting");
    meter.start(); await pass(10_000);
    expect(meter.view()).toMatchObject({ status: "on", live: LIVE, totals: { gmem: 12, ram: 128 } });
    answer = { paused: true, known: true, live: null, totals: {} }; await pass(10_000);
    expect(meter.view().status).toBe("paused");
    answer = null; await pass(10_000);
    expect(meter.view()).toMatchObject({ status: "off", reason: "the helper is not running" });
  });

  it("without a helper it asks once a minute, and loses no finished job", async () => {
    answer = null; meter.start(); await pass(10_000); jobDone("Open a folder", 50, 900); sent = [];
    await pass(180_000);
    expect(sent.length).toBe(3);
    answer = { paused: false, known: true, live: LIVE, totals: {} }; await pass(60_000);
    expect(sent.at(-1)?.body.jobs).toHaveLength(1);
  });

  it("an answer that is not one is no load", async () => {
    answer = { paused: false, known: true, live: { cpu: "much" }, totals: null }; meter.start(); await pass(10_000);
    expect(meter.view()).toMatchObject({ status: "on", live: null });
  });
});

describe("finding this page's process", () => {
  it("is tried again when it failed: soon at first, then every five minutes", async () => {
    answer = { ...answer, known: false }; meter.start(); await pass(10_000);
    expect(finds).toHaveBeenCalledTimes(1);
    await pass(30_000); expect(finds).toHaveBeenCalledTimes(2);
    await pass(60_000); expect(finds).toHaveBeenCalledTimes(3);
    await pass(120_000); expect(finds).toHaveBeenCalledTimes(4);
    await pass(290_000); expect(finds).toHaveBeenCalledTimes(4);
    await pass(10_000); expect(finds).toHaveBeenCalledTimes(5);
  });
  it("never when it is known; also while the page is hidden", async () => {
    meter.start(); await pass(60_000); expect(finds).not.toHaveBeenCalled();
    visible = false; answer = { ...answer, known: false }; await pass(60_000); expect(finds).toHaveBeenCalledTimes(1);
  });
  it("waits until the page rests: its own work would hide the pattern", async () => {
    answer = { ...answer, known: false }; const end = workRuns("activity-svg"); meter.start();
    await pass(60_000); expect(finds).not.toHaveBeenCalled();
    end(); pageWork.freeze(900); await pass(5000); expect(finds).not.toHaveBeenCalled();
    await pass(10_000); expect(finds).toHaveBeenCalledTimes(1);
  });
  it("the pattern says when it worked and when it rested, and works for about a second of one core at most", async () => {
    vi.useRealTimers();
    const pulse = await workPattern([1, 0, 1], 20);
    expect(pulse.map(([on]) => on)).toEqual([1, 0, 1]);
    for (const [, from, to] of pulse) expect(to - from).toBeGreaterThanOrEqual(19);
    expect(TAB_PATTERN.filter((b) => b === 1).length * 300).toBeLessThanOrEqual(1200);
  });
});

describe("jobs of the app", () => {
  it("a job of fewer than ten icons says nothing about 100 — it is left out", () => {
    jobDone("Approve icons", 9, 500); jobDone("Approve icons", 10, 500);
    expect(pageWork.take().jobs).toHaveLength(1);
  });
  it("a register pass is timed when it finished, not when it was cancelled or failed", async () => {
    const refs = {} as SvgRefs;
    const pass1 = beginRegister(refs, "svg", 12); await pass(480); pass1.finish();
    beginRegister(refs, "styles", 12).fail();
    expect(pageWork.take().jobs).toMatchObject([{ name: "Register icons", items: 12, ms: 480 }]);
  });
});
