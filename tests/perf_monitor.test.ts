// @vitest-environment node
// perf_monitor.test.ts — readings become minutes (2026-12-25, tools/bridge/perf/monitor.mjs; docs/current/sor/performance.md):
// the app alone (its tab, the helper, its robots) and the whole PC. The meter and the clock are stand-ins; the store is real.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openPerfStore } from "../tools/bridge/perf/store.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { createPerfMonitor } from "../tools/bridge/perf/monitor.mjs";

const MIN = 60_000, T0 = Math.floor(Date.UTC(2026, 11, 25, 9) / MIN) * MIN, CORES = 10;
type Answer = Record<string, unknown> | null;
/** A PC with a helper (100, its robot 101), the app's tab (200), another tab (201) and Chrome's graphics process (210). */
function fakePc() {
  const cpu: Record<number, number> = { 100: 1000, 101: 0, 200: 5000, 201: 9000, 210: 100 };
  const pc = { t: T0, busy: 0, all: 0, cpu, load: 40, shares: [[210, 30], [999, 5]] as number[][], asked: [] as string[], down: false, tree: [100, 101], watch: null as unknown,
    /** Lets `ms` pass: each process worked `use` (1 = one core) of it. */
    pass(ms: number, use: Record<number, number>, whole: number) { pc.t += ms; pc.all += ms * CORES; pc.busy += ms * CORES * whole; for (const [p, u] of Object.entries(use)) cpu[Number(p)] += ms * u; },
    async ask(line: string): Promise<Answer> {
      pc.asked.push(line);
      if (pc.down) return null;
      if (line.startsWith("tree")) return { pids: pc.tree };
      if (line.startsWith("watch")) return pc.watch as Answer;
      const pids = line.slice(4).split(",").filter(Boolean).map(Number).filter((p) => p in cpu);
      return { cpu: [pc.busy, pc.all], ramMb: [40_960, 131_072], gpu: { load: pc.load, usedMb: 5120, totalMb: 12_288, celsius: 60, watts: 100, shares: pc.shares },
        disk: [8, 1_000_000], graphicsMb: [[210, 1024], [999, 3000]], processes: pids.map((p) => [p, Math.round(cpu[p]), 512, T0 - 1000]) };
    } };
  return pc;
}
let dir = "";
let store: Record<string, (...a: unknown[]) => never>;
let pc: ReturnType<typeof fakePc>;
let version = "aaa1111";
type Monitor = { tick: () => Promise<void>; beat: (b: Record<string, unknown>) => Record<string, unknown>; find: (page: string) => Promise<{ ms: number }>; found: (page: string, pulse: unknown) => Promise<boolean>; pause: (on: boolean) => void; left: (page: string) => void; live: () => { app: { cpu: number | null } } | null };
let m: Monitor;
beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "perf-mon-")); store = await openPerfStore(path.join(dir, "p.sqlite")); pc = fakePc(); version = "aaa1111";
  m = createPerfMonitor({ source: { ask: pc.ask }, store, now: () => pc.t, pid: 100, cores: CORES, version: () => version, titleOf: async (v: string) => `Title of ${v}` });
});
afterEach(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });

const beat = (over: Record<string, unknown> = {}) => m.beat({ page: "p1", front: true, used: true, freezeMs: 0, clicks: 0, clickMs: 0, doing: "", jobs: [], ...over });
/** The page's tab is found: a watch in which only 200 follows the pattern. */
async function findTab() {
  const pulse = [1, 0, 1, 1, 0, 0, 1].map((on, i) => [on, pc.t + i * 300, pc.t + (i + 1) * 300]);
  const rows: number[][] = []; let a = 0;
  for (let t = pc.t - 200; t < pc.t + 2300; t += 50) { rows.push([t, Math.round(a), 0, 0]); const i = Math.floor((t - pc.t) / 300); if ([1, 0, 1, 1, 0, 0, 1][i] === 1) a += 48; }
  pc.watch = { pids: [200, 201, 210], parents: [150, 150, 150], rows };
  await m.find("p1");
  return m.found("p1", pulse);
}
async function minutes(n: number, use: Record<number, number>, whole: number, each: () => void = () => undefined) {
  for (let i = 0; i < n * 12; i++) { pc.pass(5000, use, whole); each(); await m.tick(); }
}
const rows = () => { const h = store.history({ from: T0 - MIN, to: T0 + 1000 * MIN, points: 5000, used: false }) as { columns: string[]; rows: (number | null)[][] }; return h.rows.map((r) => Object.fromEntries(r.map((v, i) => [h.columns[i], v]))); };

describe("the app alone, and the whole PC", () => {
  it("counts the app's tab, the helper and its robot — not the other tabs", async () => {
    beat(); await m.tick();
    expect(await findTab()).toBe(true);
    await m.tick();
    await minutes(2, { 100: 0.1, 101: 0.4, 200: 0.7, 201: 3 }, 0.6, beat);
    const last = rows()[1];
    expect(last.cpu).toBeCloseTo(60, 0);
    expect(last.appCpu).toBeCloseTo(12, 0); // (0.1 + 0.4 + 0.7) of 10 cores
    expect(last.appRam).toBe(1.5); // three processes of 512 MB
    expect(last).toMatchObject({ gpu: 40, appGpu: 30, gmem: 5, appGmem: 1, ram: 40, disk: 8 });
    expect((store.minute as (at: number) => unknown)(T0 + MIN)).toMatchObject({ temp: 60, watts: 100, diskBytes: 1_000_000 });
  });

  it("until the page's tab is known the app's numbers are left out — never too low", async () => {
    await minutes(2, { 100: 0.1, 200: 5 }, 0.6, beat);
    expect(rows()[1]).toMatchObject({ appCpu: null, appRam: null, appGpu: null, appGmem: null, gpu: 40 });
    expect(rows()[1].cpu).toBeCloseTo(60, 0);
    pc.load = 97; await minutes(1, {}, 0.6, beat);
    expect((beat().live as Record<string, unknown>).overload).toEqual({ part: "gpu", load: 97, app: null, byApp: false });
  });

  it("Chrome's graphics work counts for the app only while the app is in front", async () => {
    beat(); await m.tick(); await findTab();
    await minutes(2, {}, 0.2, () => beat({ front: false, used: false }));
    expect(rows()[1]).toMatchObject({ gpu: 40, appGpu: 0, appGmem: 0 });
  });

  it("a report that comes while the search ends does not lose what was found", async () => {
    beat(); await m.tick();
    const searching = findTab(); await Promise.resolve(); beat(); await new Promise((r) => setTimeout(r)); beat();
    expect(await searching).toBe(true);
    expect(beat()).toMatchObject({ known: true });
    pc.watch = { pids: [], parents: [], rows: [] };
    let free: () => void = () => undefined; const ask = pc.ask; pc.ask = async (l: string) => { if (l.startsWith("watch")) await new Promise<void>((r) => { free = r; }); return ask(l); };
    m = createPerfMonitor({ source: { ask: (l: string) => pc.ask(l) }, store, now: () => pc.t, pid: 100, version: () => version });
    beat(); const again = findTab(); await new Promise((r) => setTimeout(r)); beat(); free();
    expect(await again).toBe(true);
    expect(beat()).toMatchObject({ known: true });
  });

  it("a page loaded again: the one before it is forgotten in half a minute, not waited for", async () => {
    beat({ page: "before the reload" }); await m.tick();
    beat(); expect(await findTab()).toBe(true); await m.tick();
    const seen: unknown[] = [];
    for (let i = 0; i < 8; i++) { pc.pass(5000, { 200: 1 }, 0.5); await m.tick(); seen.push((beat().live as { app: { cpu: number | null } } | null)?.app.cpu ?? null); }
    expect(seen.slice(0, 3)).toEqual([null, null, null]); // it could still be there
    expect(seen.slice(-2)).toEqual([10, 10]);
  });

  it("a page that says goodbye is not waited for, also when its last report comes after it", async () => {
    beat({ page: "before the reload" }); await m.tick();
    beat({ page: "before the reload", front: false }); m.left("before the reload"); beat({ page: "before the reload", front: false });
    beat(); expect(await findTab()).toBe(true); await m.tick();
    for (let i = 0; i < 4; i++) { pc.pass(5000, { 200: 1 }, 0.5); await m.tick(); beat(); }
    expect((beat().live as { app: { cpu: number | null } }).app.cpu).toBe(10);
    m.left("never seen"); // changes nothing
    pc.pass(5000, { 200: 1 }, 0.5); await m.tick(); expect((beat().live as { app: { cpu: number | null } }).app.cpu).toBe(10);
    pc.pass(5000, { 200: 1 }, 0.5); beat({ page: "before the reload" }); await m.tick(); // the browser's Back brings it back
    expect((beat().live as { app: { cpu: number | null } }).app.cpu).toBeNull();
  });

  it("between the goodbye and the first report of the page that loads, the app's numbers are left out, not too low", async () => {
    beat(); await findTab(); await m.tick();
    m.left("p1");
    const seen: unknown[] = [];
    for (let i = 0; i < 5; i++) { pc.pass(5000, { 100: 0.5 }, 0.5); await m.tick(); seen.push(m.live()?.app.cpu); }
    expect(seen.slice(0, 3)).toEqual([null, null, null]);
    expect(seen[4]).toBe(5); // nobody came: the helper alone is the app
  });

  it("a robot's Chrome is always the app's, graphics too", async () => {
    pc.shares = [[101, 25]];
    await minutes(2, { 101: 1 }, 0.3);
    expect(rows()[1]).toMatchObject({ appGpu: 25 });
  });

  it("the app never shows more than the whole PC", async () => {
    pc.shares = [[101, 80]]; pc.load = 50;
    await minutes(2, { 101: 9.5 }, 0.5);
    expect(rows()[1]).toMatchObject({ appGpu: 50, gpu: 50, appCpu: 50 });
  });

  it("a closed page is forgotten after a while: its tab no longer counts", async () => {
    beat(); await m.tick(); await findTab();
    await minutes(4, { 200: 5 }, 0.6);
    expect(rows()[3].appCpu).toBe(0);
  });
});

describe("what the page tells", () => {
  it("freezes, clicks and the running job of a minute; a minute with work in the app is a used one", async () => {
    await m.tick();
    let n = 0;
    await minutes(2, {}, 0.1, () => { if (n++ === 3) beat({ freezeMs: 400, clicks: 2, clickMs: 90, doing: "Generating SVGs" }); });
    const first = (store.minute as (at: number) => Record<string, unknown>)(T0);
    expect(first).toMatchObject({ used: 1, freezeMs: 400, clicks: 2, clickMs: 90, doing: "Generating SVGs" });
    expect((store.minute as (at: number) => Record<string, unknown>)(T0 + MIN)).toMatchObject({ used: 0, freezeMs: 0 });
  });

  it("keeps finished jobs", () => {
    beat({ jobs: [{ name: "Approve icons", items: 40, ms: 1000, at: T0 }] });
    expect(store.jobs({ from: 0, to: T0 + MIN })).toEqual([{ at: T0, name: "Approve icons", items: 40, seconds: 2.5 }]);
  });

  it("the answer holds the load now, and whether the page's tab is known", async () => {
    expect(beat()).toMatchObject({ known: false, live: null });
    await m.tick(); await findTab(); await m.tick(); // a process is compared from its second reading on
    pc.pass(5000, { 200: 1 }, 0.5); await m.tick();
    expect(beat()).toMatchObject({ known: true, paused: false, live: { cpu: 50, gpu: 40, app: { cpu: 10, gpu: 30 }, overload: null } });
  });
});

describe("a page's report just after a new minute began", () => {
  it("cuts no minute short, loses no report, and the version is still noted", async () => {
    await m.tick();
    const say = () => { if (pc.t % MIN < 5000) beat({ clicks: 1, clickMs: 50 }); }; // before the reading of the same moment
    pc.t += 2000; // readings lie across the change of the minute, as in real life
    await minutes(3, {}, 0.5, say);
    const second = (store.minute as (at: number) => Record<string, unknown>)(T0 + MIN), third = (store.minute as (at: number) => Record<string, unknown>)(T0 + 2 * MIN);
    expect(second).toMatchObject({ clicks: 1, clickMs: 50, used: 1 }); expect(second.cpu).toBeCloseTo(50, 0);
    expect(third === null || third.clicks === 1).toBe(true);
    expect((store.updates() as unknown[]).length).toBe(1);
  });
});

describe("an overload now", () => {
  it("is said after a whole minute over 90 %, with the reason, and is over at once when the load falls", async () => {
    await m.tick();
    pc.load = 97; pc.shares = [[101, 71]];
    for (let i = 0; i < 11; i++) { pc.pass(5000, {}, 0.3); await m.tick(); }
    expect((beat().live as Record<string, unknown>).overload).toBeNull();
    pc.pass(5000, {}, 0.3); await m.tick();
    expect((beat().live as Record<string, unknown>).overload).toEqual({ part: "gpu", load: 97, app: 71, byApp: true });
    pc.load = 20; pc.pass(5000, {}, 0.3); await m.tick();
    expect((beat().live as Record<string, unknown>).overload).toBeNull();
  });
});

describe("care", () => {
  it("a paused meter reads nothing and writes nothing", async () => {
    await m.tick(); m.pause(true); pc.asked.length = 0;
    await minutes(2, {}, 0.5);
    expect(pc.asked).toEqual([]);
    expect(rows()).toEqual([]);
    expect(beat()).toMatchObject({ paused: true });
    m.pause(false); await minutes(2, {}, 0.5);
    expect(rows().length).toBeGreaterThan(0);
  });

  it("a meter that does not answer leaves a gap, not zeros — and the next answer is no jump", async () => {
    await minutes(1, {}, 0.5); pc.down = true; await minutes(3, {}, 0.5); pc.down = false; await minutes(2, {}, 0.5);
    expect(rows().every((r) => r.cpu !== null && Math.abs(r.cpu - 50) < 1)).toBe(true);
    expect(rows().length).toBeLessThan(5);
  });

  it("after the PC slept, the time asleep is not measured as one long reading", async () => {
    await minutes(1, {}, 0.5); pc.pass(3 * 3600_000, {}, 0); await m.tick(); await minutes(1, {}, 0.5);
    expect(rows().every((r) => Math.abs((r.cpu ?? 0) - 50) < 1)).toBe(true);
  });

  it("an update whose title cannot be read is still noted", async () => {
    m = createPerfMonitor({ source: { ask: pc.ask }, store, now: () => pc.t, pid: 100, version: () => "ccc3333", titleOf: async () => { throw new Error("no git"); } });
    await minutes(2, {}, 0.5);
    expect((store.updates() as Array<Record<string, unknown>>).map((u) => u.title)).toEqual(["ccc3333"]);
  });

  it("notes a new version of the app once, with its title", async () => {
    await minutes(1, {}, 0.5); version = "bbb2222"; await minutes(2, {}, 0.5);
    expect((store.updates() as Array<Record<string, unknown>>).map((u) => [u.version, u.title])).toEqual([["bbb2222", "Title of bbb2222"], ["aaa1111", "Title of aaa1111"]]);
  });
});
