// @vitest-environment node
// perf_measures.test.ts — the numbers as people read them (2026-12-25, src/perf/measures.ts, answers.ts, graphscale.ts;
// docs/current/sor/performance.md). User: "to understand if some changes make it weaker or stronger".
import { describe, expect, it } from "vitest";
import { nowAnswer, updateAnswer, weekAnswer } from "../src/perf/answers";
import { linesOf, niceMax, ticksOf } from "../src/perf/graphscale";
import { changeOf, chipOf, valueText } from "../src/perf/measures";
import type { PerfCompare, PerfOverload } from "../src/perf/client";

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const side = (over: Record<string, number | null> = {}) => ({ cpu: 30, gpu: 40, gmem: 5, ram: 40, disk: 8, appCpu: 15, appGpu: 19, appGmem: 1.9, appRam: 1.2, freeze: 2.1, click: 120, ...over });

describe("values", () => {
  it("have their unit, and only as many digits as help", () => {
    expect([valueText(12.4, "percent"), valueText(0.42, "percent"), valueText(5.21, "gb"), valueText(41.2, "gb"), valueText(0.64, "seconds"), valueText(48.3, "seconds"), valueText(63.7, "ms"), valueText(null, "gb"), valueText(0, "percent")])
      .toEqual(["12%", "0.4%", "5.2 GB", "41 GB", "0.6 s", "48 s", "64 ms", "–", "0%"]);
  });
});

describe("the change", () => {
  it("less is better for the app; the whole PC is only lower or higher", () => {
    expect(chipOf(changeOf(15, 10, "percent"), true)).toEqual({ text: "33% better", tone: "better" });
    expect(chipOf(changeOf(1.2, 1.3, "gb"), true)).toEqual({ text: "8% worse", tone: "worse" });
    expect(chipOf(changeOf(29, 24, "percent"), false)).toEqual({ text: "17% lower", tone: "plain" });
    expect(chipOf(changeOf(24, 29, "percent"), false)).toEqual({ text: "21% higher", tone: "plain" });
  });
  it("under 5 % — or a difference nobody can notice — is the same; without a number there is none", () => {
    expect(chipOf(changeOf(40, 41, "gb"), true)).toEqual({ text: "Same", tone: "same" });
    expect(chipOf(changeOf(0.2, 0.4, "percent"), true)?.text).toBe("Same");
    expect(changeOf(null, 5, "ms")).toBeNull();
    expect(chipOf(null, true)).toBeNull();
    expect(chipOf(changeOf(0, 20, "percent"), true)?.text).toBe("999% worse");
  });
});

describe("the three answers", () => {
  const compare = (over: Partial<PerfCompare> = {}): PerfCompare => ({ mark: 1, minutes: 600, before: side(), after: side({ appCpu: 10, appGpu: 15, appGmem: 1.6, appRam: 1.3, freeze: 0.6, click: 64 }), jobs: { "Open a folder": { before: 1.4, after: 1.4 }, "Register icons": { before: 48, after: 6.2 }, "Approve icons": { before: 2.6, after: 2.5 } }, ...over });
  it("the app right now: by its larger part", () => {
    expect(nowAnswer("on", { cpu: 12, gpu: 22 })).toEqual({ tone: "good", title: "Light load", text: "It uses 12% of the processor and 22% of the graphics card." });
    expect(nowAnswer("on", { cpu: 12, gpu: 45 }).title).toBe("Medium load");
    expect(nowAnswer("on", { cpu: 82, gpu: null })).toMatchObject({ tone: "bad", title: "Heavy load", text: "It uses 82% of the processor." });
    expect(nowAnswer("paused", null).title).toBe("Paused");
    expect(nowAnswer("on", { cpu: null, gpu: null }).title).toBe("Looking for the app’s tab");
  });
  it("after the update: counts what is better, the same and worse", () => {
    expect(updateAnswer(compare())).toEqual({ tone: "good", title: "It got stronger", text: "6 measures are better, 2 are the same, 1 is worse." });
    expect(updateAnswer(compare({ after: side({ appCpu: 30, freeze: 9 }), jobs: {} }))).toMatchObject({ tone: "bad", title: "It got weaker" });
    expect(updateAnswer(compare({ after: side(), jobs: {} }))).toMatchObject({ tone: "plain", title: "It stayed the same", text: "6 measures are the same." });
  });
  it("too early to say under an hour of work on each side", () => {
    expect(updateAnswer(compare({ minutes: 12 }))).toMatchObject({ tone: "plain", title: "Too early to say", text: "Only 12 minutes of work are measured on one side of it. It takes an hour." });
    expect(updateAnswer(null).title).toBe("No update yet");
  });
  it("the PC's week: how often it was overloaded, and what the app caused", () => {
    const span = (over: Partial<PerfOverload>): PerfOverload => ({ part: "gpu", from: new Date(2026, 11, 22, 14).getTime(), to: new Date(2026, 11, 22, 15, 10).getTime(), byApp: true, load: 97, app: 71, ...over });
    expect(weekAnswer([])).toEqual({ tone: "good", title: "Never overloaded", text: "The processor and the graphics card stayed under 90%." });
    expect(weekAnswer([span({}), span({ byApp: false }), span({ part: "cpu", byApp: false })])).toEqual({ tone: "warn", title: "Overloaded 3 times", text: "The app caused 1 of them: graphics card, Tue 22 Dec 14:00, 1 h 10 min." });
    expect(weekAnswer([span({ byApp: false })])).toMatchObject({ title: "Overloaded once", text: "The app did not cause it: graphics card, Tue 22 Dec 14:00, 1 h 10 min." });
  });
});

describe("the graph", () => {
  it("the scale ends at a round number above the highest point", () => {
    expect([niceMax([12, 31, null], "percent"), niceMax([97], "percent"), niceMax([1.3], "gb"), niceMax([4.4], "seconds"), niceMax([210], "ms"), niceMax([], "percent"), niceMax([0], "seconds")]).toEqual([40, 100, 1.5, 5, 250, 10, 1]);
  });
  it("a time without data is a gap in the line, not a line down to zero", () => {
    const lines = linesOf([[0, 10], [1, 20], [2, null], [3, 10], [9, 30], [10, 30]], { from: 0, to: 10, step: 1, max: 100 });
    expect(lines.map((l) => l.length)).toEqual([2, 1, 2]);
    expect(lines[0][0]).toEqual([5, 36.4]); // the middle of its time, 10 % up
  });
  it("the time axis: hours, days, or months, never more than ten names", () => {
    const now = new Date(2026, 11, 25, 16, 40).getTime();
    expect(ticksOf(now - 7 * DAY, now).map((t) => t.label)).toEqual(["Sat 19", "Sun 20", "Mon 21", "Tue 22", "Wed 23", "Thu 24", "Fri 25 Dec"]);
    expect(ticksOf(now - HOUR, now).map((t) => t.label)).toEqual(["15:40", "15:50", "16:00", "16:10", "16:20", "16:30", "16:40"]);
    expect(ticksOf(now - DAY, now).map((t) => t.label)).toEqual(["18:00", "21:00", "Fri 25", "03:00", "06:00", "09:00", "12:00", "15:00"]);
    for (const days of [30, 90, 400, 1500]) { const n = ticksOf(now - days * DAY, now).length; expect(n, `${days} days`).toBeGreaterThan(2); expect(n, `${days} days`).toBeLessThanOrEqual(10); }
  });
});
