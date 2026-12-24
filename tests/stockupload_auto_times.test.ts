// stockupload_auto_times.test.ts — when a stock may be uploaded to (2026-12-24, user: "uploading only if it is
// 21:00 Monday – Thursday 23:59"; stockupload/autotimes.ts, docs/current/sor/stock-upload-auto.md). Local time.
import { describe, expect, it } from "vitest";
import { draftOf, settingsOf } from "../src/stockupload/autodraft";
import { AUTO_OFF, DEFAULT_AUTO, dueAt, parseAuto, turnedOn, type AutoDoc } from "../src/stockupload/automodel";
import { isOpen, opensAt, parseTimes, timesWords, type AutoTimes } from "../src/stockupload/autotimes";
import { autoLine } from "../src/stockupload/autowords";
import type { UploadFactory } from "../src/stockupload/factorymodel";

/** 2027-01-04 is a Monday. */
const at = (day: number, time: string): number => new Date(`2027-01-${String(3 + day).padStart(2, "0")}T${time}:00`).getTime();
const MON = 1, WED = 3, THU = 4, FRI = 5, SUN = 7, NEXT_MON = 8;
const span: AutoTimes = { fromDay: 1, from: "21:00", toDay: 4, to: "23:59", daily: false };
const nights: AutoTimes = { ...span, daily: true };

describe("from Monday 21:00 to Thursday 23:59, without a break", () => {
  it.each([[MON, "20:59", false], [MON, "21:00", true], [WED, "10:00", true], [THU, "23:59", true], [FRI, "00:00", false], [SUN, "22:00", false]])("day %i %s: %s", (day, time, open) => {
    expect(isOpen(span, at(day, time))).toBe(open);
  });
  it("opens next on Monday 21:00", () => {
    expect(opensAt(span, at(FRI, "08:00"))).toBe(at(NEXT_MON, "21:00"));
    expect(opensAt(span, at(MON, "20:00"))).toBe(at(MON, "21:00"));
    expect(opensAt(span, at(WED, "10:00"))).toBe(at(WED, "10:00"));
  });
});

describe("the same days, only between these hours each day", () => {
  it.each([[MON, "21:00", true], [WED, "10:00", false], [WED, "22:30", true], [THU, "23:59", true], [FRI, "21:30", false]])("day %i %s: %s", (day, time, open) => {
    expect(isOpen(nights, at(day, time))).toBe(open);
  });
  it("opens again the same evening, and after Thursday on Monday", () => {
    expect(opensAt(nights, at(WED, "10:00"))).toBe(at(WED, "21:00"));
    expect(opensAt(nights, at(FRI, "10:00"))).toBe(at(NEXT_MON, "21:00"));
  });
  it("hours over midnight belong to the evening they began on", () => {
    const late: AutoTimes = { fromDay: 1, from: "22:00", toDay: 4, to: "06:00", daily: true };
    expect([isOpen(late, at(MON, "05:00")), isOpen(late, at(MON, "23:00")), isOpen(late, at(FRI, "05:59")), isOpen(late, at(FRI, "22:30"))]).toEqual([false, true, true, false]);
  });
});

it("a span over the weekend, and one that ends before it begins on the same day, go round the week", () => {
  const weekend: AutoTimes = { fromDay: 5, from: "18:00", toDay: 1, to: "08:00", daily: false };
  expect([isOpen(weekend, at(SUN, "12:00")), isOpen(weekend, at(MON, "07:00")), isOpen(weekend, at(WED, "12:00"))]).toEqual([true, true, false]);
  const nearlyAlways: AutoTimes = { fromDay: 1, from: "12:00", toDay: 1, to: "08:00", daily: false };
  expect([isOpen(nearlyAlways, at(MON, "10:00")), isOpen(nearlyAlways, at(WED, "10:00"))]).toEqual([false, true]);
});

describe("in the circle", () => {
  const doc = (step: "check" | "upload" | "arrive" | "submit", times: AutoTimes | null = span): AutoDoc => ({ stock: "adobe-stock", settings: { ...DEFAULT_AUTO, times: 1, window: times }, state: { ...turnedOn(at(FRI, "07:00")), step, nextAt: at(FRI, "08:00") } });
  it("looking for room and uploading wait for the window; what was uploaded is still submitted", () => {
    const now = at(FRI, "09:00");
    expect(dueAt(doc("check"), now)).toBe(at(NEXT_MON, "21:00"));
    expect(dueAt(doc("upload"), now)).toBe(at(NEXT_MON, "21:00"));
    expect(dueAt(doc("arrive"), now)).toBe(at(FRI, "08:00"));
    expect(dueAt(doc("submit"), now)).toBe(at(FRI, "08:00"));
    expect(dueAt(doc("check", null), now)).toBe(at(FRI, "08:00"));
  });
  it("a step that became due while it was open but was missed waits too", () => {
    expect(dueAt({ ...doc("check"), state: { ...doc("check").state, nextAt: at(THU, "23:50") } }, at(FRI, "00:10"))).toBe(at(NEXT_MON, "21:00"));
  });
  it("its line says what it waits for", () => {
    const line = autoLine(doc("check"), null, at(FRI, "09:00"));
    expect(line.what).toBe("Uploads only Monday 21:00 – Thursday 23:59. Next look at Adobe Stock");
    expect(line.clock).toBe("84:00:00");
  });
});

describe("kept and typed", () => {
  it("anything damaged is no window at all", () => {
    expect(parseTimes(span)).toEqual(span);
    for (const bad of [null, {}, { ...span, from: "25:00" }, { ...span, toDay: 7 }, { ...span, to: "" }]) expect(parseTimes(bad)).toBeNull();
    const stored = JSON.stringify({ v: 1, settings: { ...DEFAULT_AUTO, window: nights }, state: AUTO_OFF });
    expect(parseAuto("shutterstock", stored).settings.window).toEqual(nights);
    expect(parseAuto("shutterstock", JSON.stringify({ v: 1, settings: { below: 50 }, state: AUTO_OFF })).settings.window).toBeNull();
  });
  it("in words", () => {
    expect(timesWords(span)).toBe("Monday 21:00 – Thursday 23:59");
    expect(timesWords(nights)).toBe("Monday – Thursday, each day 21:00 – 23:59");
    expect(timesWords({ ...nights, toDay: 1 })).toBe("Monday, 21:00 – 23:59");
  });
  it("off at first; turned on, it starts from the user's example, and both times are needed", () => {
    const F: UploadFactory[] = [{ id: "a", stockId: "adobe-stock", name: "a", updatedAt: "", lines: [] }];
    const draft = draftOf({ stock: "adobe-stock", settings: DEFAULT_AUTO, state: AUTO_OFF }, "x");
    expect(draft.limited).toBe(false);
    expect(settingsOf("adobe-stock", draft, F)).toMatchObject({ window: null });
    expect(settingsOf("adobe-stock", { ...draft, limited: true }, F)).toMatchObject({ window: span });
    expect(settingsOf("adobe-stock", { ...draft, limited: true, window: { ...span, to: "" } }, F)).toMatch(/Adobe Stock: write both times/);
  });
});
