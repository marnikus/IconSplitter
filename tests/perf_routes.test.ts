// @vitest-environment node
// perf_routes.test.ts — /perf/* of the local helper (2026-12-25, tools/bridge/perf/routes.mjs; docs/current/sor/performance.md).
// Everything a page sends is checked before it is kept; nothing is measured in a helper started by a test.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { createPerf } from "../tools/bridge/perf/routes.mjs";

const MIN = 60_000, NOW = Date.UTC(2026, 11, 25, 16);
type Out = { status: number; body: Record<string, unknown> };
type Perf = { handle: (...a: unknown[]) => Promise<unknown>; start: () => Promise<void>; stop: () => void; store: () => Record<string, (...a: unknown[]) => never> | null };
let dir = "", asked: string[] = [], perf: Perf;
const source = { ask: async (line: string) => { asked.push(line); return null; }, stop: () => undefined };
const make = (over: Record<string, unknown> = {}): Perf => createPerf({ folder: dir, on: true, source, now: () => NOW, version: () => "aaa1111", titleOf: async () => "Title", ...over });
beforeEach(async () => { dir = mkdtempSync(path.join(tmpdir(), "perf-routes-")); asked = []; perf = make(); await perf.start(); });
afterEach(() => { perf.stop(); rmSync(dir, { recursive: true, force: true }); });

async function post(url: string, body: unknown = {}, p = perf, method = "POST"): Promise<Out> {
  let out: Out = { status: 0, body: {} };
  const json = (_r: unknown, status: number, value: Record<string, unknown>) => { out = { status, body: value }; return 0; };
  await p.handle({ method }, {}, url, { readBody: async () => (typeof body === "string" ? body : JSON.stringify(body)), json });
  return out;
}
const beat = (over: Record<string, unknown> = {}) => ({ page: "p1", front: true, used: true, freezeMs: 120, clicks: 1, clickMs: 40, doing: "Generating SVGs", jobs: [], ...over });

describe("/perf", () => {
  it("takes a page's report and answers with the load now", async () => {
    expect(await post("/perf/beat", beat({ jobs: [{ name: "Approve icons", items: 40, ms: 1000, at: NOW - 500 }] }))).toMatchObject({ status: 200, body: { ok: true, known: false, paused: false, live: null } });
    expect(perf.store()?.jobs({ from: 0, to: NOW })).toHaveLength(1);
  });

  it("takes a page's goodbye", async () => {
    await post("/perf/beat", beat());
    expect(await post("/perf/left", { page: "p1" })).toMatchObject({ status: 200, body: { ok: true } });
    expect((await post("/perf/left", { page: 5 })).status).toBe(400);
  });

  it("refuses a report that is not one, and keeps none of it", async () => {
    for (const bad of [{}, beat({ page: 5 }), beat({ freezeMs: -1 }), beat({ freezeMs: "a" }), beat({ clicks: 1e9 }), beat({ jobs: [{ name: "x", items: 0, ms: 5, at: NOW }] }), beat({ jobs: "no" }), "not json"]) {
      expect((await post("/perf/beat", bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(perf.store()?.jobs({ from: 0, to: NOW })).toHaveLength(0);
  });

  it("answers the graph, the overloads, the jobs, the updates and the comparison together", async () => {
    const s = perf.store()!;
    for (let i = 0; i < 20; i++) s.addMinute({ at: NOW - (20 - i) * MIN, used: 1, cpu: i < 10 ? 40 : 95, gpu: null, appCpu: i < 10 ? 20 : 10 });
    s.addUpdate({ at: NOW - 10 * MIN, version: "bbb2222", title: "Faster" });
    const got = await post("/perf/history", { hours: 1, used: true, points: 400, mark: null });
    expect(got.body).toMatchObject({ ok: true, since: NOW - 20 * MIN, paused: false, updates: [{ version: "bbb2222", title: "Faster" }], overloads: [{ part: "cpu", byApp: false }], compare: { mark: NOW - 10 * MIN, minutes: 10, before: { appCpu: 20 }, after: { appCpu: 10 } } });
    expect((got.body.history as { rows: unknown[] }).rows).toHaveLength(20);
  });

  it("“all” starts with the first measured minute, and a chosen update is the one compared", async () => {
    const s = perf.store()!;
    s.addMinute({ at: NOW - 900 * 60 * MIN, used: 1, cpu: 10 });
    s.addUpdate({ at: NOW - 100 * MIN, version: "a", title: "A" }); s.addUpdate({ at: NOW - 50 * MIN, version: "b", title: "B" });
    const got = await post("/perf/history", { hours: null, used: false, points: 200, mark: NOW - 100 * MIN });
    expect((got.body.history as { from: number }).from).toBe(NOW - 900 * 60 * MIN);
    expect(got.body.compare).toMatchObject({ mark: NOW - 100 * MIN });
  });

  it("without an update there is nothing to compare; wrong questions are refused", async () => {
    expect((await post("/perf/history", { hours: 24, used: true, points: 300, mark: null })).body.compare).toBeNull();
    for (const bad of [{ hours: -1, used: true, points: 300, mark: null }, { hours: 24, used: true, points: 1e6, mark: null }, { hours: 24, used: "x", points: 300, mark: null }]) expect((await post("/perf/history", bad)).status).toBe(400);
  });

  it("the pause is switched and answered", async () => {
    expect((await post("/perf/pause", { paused: true })).body).toMatchObject({ ok: true, paused: true });
    expect((await post("/perf/beat", beat())).body).toMatchObject({ paused: true });
  });

  it("the search for the tab: the page is told how long to work, and a search nobody asked for finds nothing", async () => {
    await post("/perf/beat", beat());
    expect((await post("/perf/find", { page: "p1" })).body).toMatchObject({ ok: true, ms: 3600 });
    expect(asked.some((l) => l.startsWith("watch"))).toBe(true);
    expect((await post("/perf/found", { page: "p1", pulse: [[1, 1, 2], [0, 2, 3], [1, 3, 4]] })).body).toMatchObject({ ok: true, found: false });
    expect((await post("/perf/found", { page: "p1", pulse: "x" })).status).toBe(400);
  });

  it("a helper that does not measure says so; an unknown address is not found", async () => {
    const off = make({ on: false }); asked = []; await off.start();
    expect(await post("/perf/history", { hours: 1, used: true, points: 10, mark: null }, off)).toMatchObject({ status: 503, body: { reason: expect.stringContaining("does not measure") } });
    expect(asked).toEqual([]);
    expect((await post("/perf/nothing")).status).toBe(404);
    expect((await post("/perf/beat", beat(), perf, "GET")).status).toBe(404);
  });
});
