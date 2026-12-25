// @vitest-environment node
// perf_store.test.ts — the measured minutes in their own SQLite file (2026-12-25, tools/bridge/perf/store.mjs;
// docs/current/sor/performance.md). User: "It will collect data over a long period and easily see all period of time as
// graph, to understand if some changes make it stronger or weaker". Real SQLite, a temp file per test.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openPerfStore } from "../tools/bridge/perf/store.mjs";

const MIN = 60_000, T0 = Math.floor(Date.UTC(2026, 11, 20, 9) / MIN) * MIN;
const minute = (i: number, over: Record<string, unknown> = {}) => ({
  at: T0 + i * MIN, used: 1, cpu: 30, gpu: 40, gmem: 5, ram: 40, disk: 8, diskBytes: 1000, temp: 60, watts: 100,
  appCpu: 10, appGpu: 20, appGmem: 1.5, appRam: 1.2, freezeMs: 600, clicks: 2, clickMs: 100, doing: "", ...over,
});
let dir = "";
let s: Record<string, (...a: unknown[]) => never>;
beforeEach(async () => { dir = mkdtempSync(path.join(tmpdir(), "perf-")); s = await openPerfStore(path.join(dir, "deep", "performance.sqlite")); });
afterEach(() => { s.close(); rmSync(dir, { recursive: true, force: true }); });

describe("measured minutes", () => {
  it("are kept over a restart, one row per minute, and tell since when", async () => {
    expect(s.since()).toBeNull();
    s.addMinute(minute(0)); s.addMinute(minute(0, { cpu: 50 })); s.addMinute(minute(1));
    s.close();
    s = await openPerfStore(path.join(dir, "deep", "performance.sqlite"));
    expect(s.since()).toBe(T0);
    const h = s.history({ from: T0, to: T0 + 5 * MIN, points: 400, used: false }) as { step: number; rows: number[][]; columns: string[] };
    expect(h.step).toBe(MIN);
    expect(h.rows.map((r) => r[h.columns.indexOf("cpu")])).toEqual([50, 30]);
  });

  it("a long time is answered as few averaged points, and a time without data stays a gap", () => {
    for (let i = 0; i < 300; i++) if (i < 100 || i >= 200) s.addMinute(minute(i, { cpu: i < 100 ? 20 : 60 }));
    const h = s.history({ from: T0, to: T0 + 300 * MIN, points: 30, used: false }) as { step: number; rows: number[][]; columns: string[] };
    expect(h.step).toBe(10 * MIN);
    const cpu = h.columns.indexOf("cpu");
    expect(h.rows).toHaveLength(20);
    expect(h.rows.map((r) => r[0])).toEqual([...Array(10).keys(), ...[...Array(10).keys()].map((i) => i + 20)].map((i) => T0 + i * 10 * MIN));
    expect([h.rows[0][cpu], h.rows[19][cpu]]).toEqual([20, 60]);
  });

  it("over two weeks and more a point is a whole day: one line, not a piece for every working day", () => {
    for (let d = 0; d < 20; d++) for (let i = 0; i < 5; i++) s.addMinute(minute(d * 1440 + i));
    const h = s.history({ from: T0, to: T0 + 20 * 1440 * MIN, points: 336, used: false }) as { step: number; rows: number[][] };
    expect([h.step, h.rows.length]).toEqual([1440 * MIN, 20]);
  });

  it("“only while I use the app” leaves the other minutes out", () => {
    s.addMinute(minute(0)); s.addMinute(minute(1, { used: 0, cpu: 90 }));
    const ask = (used: boolean) => (s.history({ from: T0, to: T0 + 2 * MIN, points: 400, used }) as { rows: number[][] }).rows.length;
    expect([ask(false), ask(true)]).toEqual([2, 1]);
  });

  it("a number that was not measured is no number, not zero", () => {
    s.addMinute(minute(0, { gpu: null, temp: null }));
    const h = s.history({ from: T0, to: T0 + MIN, points: 400, used: false }) as { rows: (number | null)[][]; columns: string[] };
    expect(h.rows[0][h.columns.indexOf("gpu")]).toBeNull();
  });

  it("one click counts as one click: a minute with many weighs more than a minute with one", () => {
    s.addMinute(minute(0, { clicks: 1, clickMs: 300 })); s.addMinute(minute(1, { clicks: 9, clickMs: 900 })); s.addMinute(minute(2, { clicks: 0, clickMs: 0 }));
    const h = s.history({ from: T0, to: T0 + 3 * MIN, points: 1, used: false }) as { rows: (number | null)[][]; columns: string[] };
    expect(h.rows[0][h.columns.indexOf("click")]).toBe(120);
    expect(h.rows[0][h.columns.indexOf("freeze")]).toBe(0.6);
  });
});

describe("overloads", () => {
  const spans = (used = false) => s.overloads({ from: T0, to: T0 + 100 * MIN, used }) as Array<Record<string, unknown>>;
  it("minutes over 90 % in a row are one overload, and the app is the reason only when it took more than half", () => {
    for (let i = 0; i < 30; i++) s.addMinute(minute(i, i >= 5 && i < 9 ? { gpu: 97, appGpu: 71 } : i >= 20 && i < 22 ? { cpu: 95, appCpu: 12 } : {}));
    expect(spans()).toEqual([
      { part: "gpu", from: T0 + 5 * MIN, to: T0 + 9 * MIN, byApp: true, load: 97, app: 71 },
      { part: "cpu", from: T0 + 20 * MIN, to: T0 + 22 * MIN, byApp: false, load: 95, app: 12 },
    ]);
  });
  it("none in a calm time, and none from the minutes left out", () => {
    s.addMinute(minute(0)); s.addMinute(minute(1, { cpu: 99, used: 0 }));
    expect(spans(true)).toEqual([]);
    expect(spans(false)).toHaveLength(1);
  });
});

describe("app updates: before and after", () => {
  it("an update is noted once, the newest first", () => {
    s.addUpdate({ at: T0, version: "aaa1111", title: "First" }); s.addUpdate({ at: T0 + MIN, version: "aaa1111", title: "First" }); s.addUpdate({ at: T0 + 2 * MIN, version: "bbb2222", title: "Second" });
    expect(s.updates()).toEqual([{ at: T0 + 2 * MIN, version: "bbb2222", title: "Second" }, { at: T0, version: "aaa1111", title: "First" }]);
  });

  it("compares the same number of minutes on both sides — the ones right before the update", () => {
    for (let i = 0; i < 40; i++) s.addMinute(minute(i, { appCpu: i < 20 ? 50 : i < 30 ? 15 : 10 }));
    const got = s.compare({ mark: T0 + 30 * MIN, used: true }) as { minutes: number; before: Record<string, number>; after: Record<string, number> };
    expect(got.minutes).toBe(10);
    expect([got.before.appCpu, got.after.appCpu]).toEqual([15, 10]);
  });

  it("without minutes on one side there is nothing to compare", () => {
    s.addMinute(minute(5));
    expect(s.compare({ mark: T0, used: true })).toMatchObject({ minutes: 0, before: null, after: null });
    expect(s.compare({ mark: T0 + 60 * MIN, used: true })).toMatchObject({ minutes: 0 });
  });

  it("jobs are compared by the time for 100 icons, all icons of the runs together", () => {
    const run = (i: number, items: number, ms: number) => s.addJob({ at: T0 + i * MIN, name: "Register icons", items, ms });
    run(1, 100, 48_000); run(2, 300, 144_000); run(10, 200, 12_000);
    const got = s.compare({ mark: T0 + 5 * MIN, used: true }) as { jobs: Record<string, unknown> };
    expect(got.jobs).toEqual({ "Register icons": { before: 48, after: 6 } });
    expect(s.jobs({ from: T0, to: T0 + 60 * MIN })).toEqual([
      { at: T0 + MIN, name: "Register icons", items: 100, seconds: 48 }, { at: T0 + 2 * MIN, name: "Register icons", items: 300, seconds: 48 }, { at: T0 + 10 * MIN, name: "Register icons", items: 200, seconds: 6 },
    ]);
  });
});

describe("the last time of each job", () => {
  it("is known whatever time the graph shows", () => {
    s.addJob({ at: T0, name: "Open a folder", items: 200, ms: 3000 }); s.addJob({ at: T0 + MIN, name: "Open a folder", items: 100, ms: 1400 }); s.addJob({ at: T0 - MIN, name: "Approve icons", items: 50, ms: 1000 });
    expect(s.lastJobs()).toEqual({ "Approve icons": { at: T0 - MIN, items: 50, seconds: 2 }, "Open a folder": { at: T0 + MIN, items: 100, seconds: 1.4 } });
  });
});

describe("the pause", () => {
  it("is remembered over a restart", async () => {
    expect(s.paused()).toBe(false);
    s.setPaused(true); s.close();
    s = await openPerfStore(path.join(dir, "deep", "performance.sqlite"));
    expect(s.paused()).toBe(true);
  });
});
