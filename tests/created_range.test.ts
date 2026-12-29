// created_range.test.ts — the "Created" From–to filter every upload/builder list shares (2026-12-29, user: "add in
// tabs new sorting option (date creating - range to sort group of created icons)"). Local calendar days, both ends
// inclusive; the quick picks and the label come from an injected `now`, so these never depend on the clock.
// Dates are built with the local `new Date(y, m, d, h)`, never "…Z" strings: the day edges are the user's own days.
import { describe, expect, it } from "vitest";
import {
  ANY_CREATED, CREATED_PICKS, createdLabel, dayOf, editRange, inCreatedRange, isAnyCreated, parseCreatedRange, pickRange,
} from "../src/lib/createdrange";
import { compareCreated, fingerprintTime, svgCreatedAtOf, timeOf } from "../src/lib/createdtime";
import type { SvgVersion } from "../src/lib/svgmodel";

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const NOW = new Date(2026, 11, 29, 15, 30); // Tue 29 Dec 2026, 15:30 local

describe("parseCreatedRange (RULE 13)", () => {
  it("keeps two real days, and one open end", () => {
    expect(parseCreatedRange({ from: "2026-12-20", to: "2026-12-28" })).toEqual({ from: "2026-12-20", to: "2026-12-28" });
    expect(parseCreatedRange({ from: "2026-12-20" })).toEqual({ from: "2026-12-20", to: null });
    expect(parseCreatedRange({ to: "2026-12-28", from: null })).toEqual({ from: null, to: "2026-12-28" });
  });
  it("anything unknown or invalid is no range; an invalid end alone is dropped", () => {
    for (const raw of [null, undefined, 7, "2026-12-20", [], {}]) expect(parseCreatedRange(raw)).toEqual(ANY_CREATED);
    expect(parseCreatedRange({ from: "2026-02-30", to: "2026-12-28" })).toEqual({ from: null, to: "2026-12-28" });
    expect(parseCreatedRange({ from: "2026-13-01", to: "20261228" })).toEqual(ANY_CREATED);
    expect(parseCreatedRange({ from: 20261220, to: "2026-1-2" })).toEqual(ANY_CREATED);
  });
  it("From after To is swapped, never an empty list", () => {
    expect(parseCreatedRange({ from: "2026-12-28", to: "2026-12-20" })).toEqual({ from: "2026-12-20", to: "2026-12-28" });
  });
  it("isAnyCreated: only both ends open", () => {
    expect(isAnyCreated(ANY_CREATED)).toBe(true);
    expect(isAnyCreated({ from: "2026-12-20", to: null })).toBe(false);
    expect(isAnyCreated({ from: null, to: "2026-12-20" })).toBe(false);
  });
});

describe("editRange: the end the user edits wins (no swap while typing)", () => {
  it("From after To moves To to it; To before From moves From to it; clearing an end opens it", () => {
    const r = { from: "2026-12-01", to: "2026-12-05" };
    expect(editRange(r, "from", "2026-12-10")).toEqual({ from: "2026-12-10", to: "2026-12-10" });
    expect(editRange(editRange(r, "from", "2026-12-10"), "to", "2026-12-15")).toEqual({ from: "2026-12-10", to: "2026-12-15" });
    expect(editRange(r, "to", "2026-11-20")).toEqual({ from: "2026-11-20", to: "2026-11-20" });
    expect(editRange(r, "from", "2026-12-03")).toEqual({ from: "2026-12-03", to: "2026-12-05" });
    expect(editRange(r, "to", null)).toEqual({ from: "2026-12-01", to: null });
    expect(editRange(r, "from", "2026-02-30")).toEqual({ from: null, to: "2026-12-05" }); // not a day: that end opens
  });
});

describe("inCreatedRange: local day edges", () => {
  const range = { from: "2026-12-20", to: "2026-12-28" };
  it("both days are whole and inclusive", () => {
    expect(inCreatedRange(at(2026, 12, 20, 0, 0), range)).toBe(true);
    expect(inCreatedRange(at(2026, 12, 28, 23, 59), range)).toBe(true);
    expect(inCreatedRange(at(2026, 12, 19, 23, 59), range)).toBe(false);
    expect(inCreatedRange(at(2026, 12, 29, 0, 0), range)).toBe(false);
  });
  it("an open end reaches as far as it goes", () => {
    expect(inCreatedRange(at(2001, 1, 1), { from: null, to: "2026-12-28" })).toBe(true);
    expect(inCreatedRange(at(2026, 12, 29), { from: null, to: "2026-12-28" })).toBe(false);
    expect(inCreatedRange(at(2099, 1, 1), { from: "2026-12-20", to: null })).toBe(true);
  });
  it("a row with no time is in no range, and shown when the range is any", () => {
    expect(inCreatedRange(null, range)).toBe(false);
    expect(inCreatedRange(null, ANY_CREATED)).toBe(true);
    expect(inCreatedRange(at(1999, 1, 1), ANY_CREATED)).toBe(true);
  });
  it("dayOf is the local calendar day", () => {
    expect(dayOf(at(2026, 1, 5, 0, 1))).toBe("2026-01-05");
    expect(dayOf(at(2026, 12, 31, 23, 59))).toBe("2026-12-31");
  });
});

describe("quick picks, from a fixed now", () => {
  it("offers Today, Yesterday, Last 7 days, Last 30 days, This month and All time", () => {
    expect(CREATED_PICKS.map(([k]) => k)).toEqual(["today", "yesterday", "last7", "last30", "month", "all"]);
  });
  it("each pick is the days it says, today included", () => {
    expect(pickRange("today", NOW)).toEqual({ from: "2026-12-29", to: "2026-12-29" });
    expect(pickRange("yesterday", NOW)).toEqual({ from: "2026-12-28", to: "2026-12-28" });
    expect(pickRange("last7", NOW)).toEqual({ from: "2026-12-23", to: "2026-12-29" });
    expect(pickRange("last30", NOW)).toEqual({ from: "2026-11-30", to: "2026-12-29" });
    expect(pickRange("month", NOW)).toEqual({ from: "2026-12-01", to: "2026-12-29" });
    expect(pickRange("all", NOW)).toEqual(ANY_CREATED);
  });
  it("yesterday of the 1st of January is in the year before", () => {
    expect(pickRange("yesterday", new Date(2027, 0, 1, 8))).toEqual({ from: "2026-12-31", to: "2026-12-31" });
  });
});

describe("createdLabel", () => {
  it("says what is picked, shortly", () => {
    expect(createdLabel(ANY_CREATED, NOW)).toBe("Created: any");
    expect(createdLabel(pickRange("today", NOW), NOW)).toBe("Created: today");
    expect(createdLabel(pickRange("yesterday", NOW), NOW)).toBe("Created: yesterday");
    expect(createdLabel({ from: "2026-12-20", to: "2026-12-28" }, NOW)).toBe("Created: 20–28 Dec 2026");
    expect(createdLabel({ from: "2026-11-20", to: "2026-12-28" }, NOW)).toBe("Created: 20 Nov – 28 Dec 2026");
    expect(createdLabel({ from: "2025-11-20", to: "2026-12-28" }, NOW)).toBe("Created: 20 Nov 2025 – 28 Dec 2026");
    expect(createdLabel({ from: "2026-12-05", to: "2026-12-05" }, NOW)).toBe("Created: 5 Dec 2026");
    expect(createdLabel({ from: "2026-12-20", to: null }, NOW)).toBe("Created: from 20 Dec 2026");
    expect(createdLabel({ from: null, to: "2026-12-28" }, NOW)).toBe("Created: until 28 Dec 2026");
  });
});

describe("created times (the svg-created rule, lib/createdtime)", () => {
  const v = (o: Partial<SvgVersion>) => ({ requestedAt: "2026-12-01T10:00:00.000Z", completedAt: null, ...o }) as SvgVersion;
  it("the SVG's own file time, else when it was finished, else when it was asked for", () => {
    expect(svgCreatedAtOf(v({ fileTime: "2025-06-01T00:00:00.000Z", completedAt: "2026-12-02T00:00:00.000Z" }))).toBe(Date.parse("2025-06-01T00:00:00.000Z"));
    expect(svgCreatedAtOf(v({ completedAt: "2026-12-02T00:00:00.000Z" }))).toBe(Date.parse("2026-12-02T00:00:00.000Z"));
    expect(svgCreatedAtOf(v({ completedAt: "broken" }))).toBe(Date.parse("2026-12-01T10:00:00.000Z"));
    expect(svgCreatedAtOf(v({ requestedAt: "", completedAt: null }))).toBeNull();
    expect(svgCreatedAtOf(null)).toBeNull();
  });
  it("a scan fingerprint size:mtime carries the file time; missing or zero carries none", () => {
    expect(fingerprintTime("120:1767000000000")).toBe(1767000000000);
    expect(fingerprintTime("missing")).toBeNull();
    expect(fingerprintTime("12:0")).toBeNull();
    expect(fingerprintTime("12:abc")).toBeNull();
  });
  it("timeOf: an ISO text or nothing", () => {
    expect(timeOf("2026-12-02T00:00:00.000Z")).toBe(Date.parse("2026-12-02T00:00:00.000Z"));
    expect(timeOf("nope")).toBeNull();
    expect(timeOf(null)).toBeNull();
    expect(timeOf(undefined)).toBeNull();
  });
  it("compareCreated: newest or oldest first, a row with no time last both ways, equal = 0 (the order before stays)", () => {
    const times = [at(2026, 12, 2), null, at(2026, 12, 9), at(2026, 12, 5)];
    expect([...times].sort((a, b) => compareCreated(a, b, "newest"))).toEqual([at(2026, 12, 9), at(2026, 12, 5), at(2026, 12, 2), null]);
    expect([...times].sort((a, b) => compareCreated(a, b, "oldest"))).toEqual([at(2026, 12, 2), at(2026, 12, 5), at(2026, 12, 9), null]);
    expect(compareCreated(5, 5, "newest")).toBe(0);
    expect(compareCreated(null, null, "oldest")).toBe(0);
  });
});
