// @vitest-environment node
// perf_tab.test.ts — which browser process is the app's own tab (2026-12-25, tools/bridge/perf/tab.mjs;
// docs/current/sor/performance.md). User: "chrome only tab with my app? … I prefer to isolate the app's performance".
// Windows does not say which tab a process belongs to. The page works in a known on/off pattern for two seconds and the
// helper takes the process that follows it.
import { describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { matchTab } from "../tools/bridge/perf/tab.mjs";

const PATTERN = [1, 0, 1, 1, 0, 0, 1], BEAT = 300, T0 = 1_000_000;
const pulse = PATTERN.map((on, i) => [on, T0 + i * BEAT, T0 + (i + 1) * BEAT]);
/** Readings every 60 ms from before the pattern to after it; `use(ms)` = how busy the process is at that time (0–1). */
function watch(uses: Record<number, (at: number) => number>, from = T0 - 400, to = T0 + 2600) {
  const pids = Object.keys(uses).map(Number), cpu = pids.map(() => 5000);
  const rows: number[][] = [];
  for (let t = from; t <= to; t += 60) { rows.push([t, ...cpu.map(Math.round)]); pids.forEach((p, i) => { cpu[i] += 60 * uses[p](t); }); }
  return { pids, parents: pids.map(() => 1), rows };
}
const inPattern = (at: number) => { const i = Math.floor((at - T0) / BEAT); return PATTERN[i] === 1 ? 0.95 : 0.03; };

describe("finding the app's own tab", () => {
  it("takes the process that follows the pattern, with busy and quiet tabs beside it", () => {
    let n = 0;
    const video = () => [0.8, 0.2, 0.5, 0.6][n++ % 4];
    expect(matchTab(watch({ 11: video, 22: inPattern, 33: () => 0, 44: () => 1 }), pulse)).toBe(22);
  });

  it("says nothing when no process follows it — never a guess", () => {
    expect(matchTab(watch({ 11: () => 0.5, 33: () => 0 }), pulse)).toBeNull();
    expect(matchTab(watch({ 11: () => 1 }), pulse)).toBeNull();
  });

  it("says nothing when two follow it alike", () => {
    expect(matchTab(watch({ 11: inPattern, 22: inPattern }), pulse)).toBeNull();
  });

  it("still finds it on a busy PC, where the pattern gets only a part of a core", () => {
    expect(matchTab(watch({ 11: () => 0.4, 22: (t) => inPattern(t) * 0.7 }), pulse)).toBe(22);
  });

  it("refuses readings that do not cover the pattern, and an empty answer", () => {
    expect(matchTab(watch({ 22: inPattern }, T0 + 900), pulse)).toBeNull();
    expect(matchTab({ pids: [], parents: [], rows: [] }, pulse)).toBeNull();
    expect(matchTab(null, pulse)).toBeNull();
    expect(matchTab(watch({ 22: inPattern }), [])).toBeNull();
  });
});
