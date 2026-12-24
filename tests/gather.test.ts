// gather.test.ts — many small results shown in a few drawings (2026-12-24, src/lib/gather.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGather } from "../src/lib/gather";

beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }); });
afterEach(() => { vi.useRealTimers(); });

describe("gathering results", () => {
  it("hands the first over at once, the ones that follow quickly together and in order", () => {
    const give = createGather(100), seen: string[] = [];
    give(() => seen.push("a"));
    expect(seen).toEqual(["a"]);
    vi.advanceTimersByTime(20); give(() => seen.push("b"));
    vi.advanceTimersByTime(30); give(() => seen.push("c"));
    expect(seen).toEqual(["a"]);
    vi.advanceTimersByTime(50);
    expect(seen).toEqual(["a", "b", "c"]);
    vi.advanceTimersByTime(20); give(() => seen.push("d"));
    expect(seen).toHaveLength(3);
    vi.advanceTimersByTime(100);
    expect(seen).toEqual(["a", "b", "c", "d"]);
    vi.advanceTimersByTime(500); give(() => seen.push("e"));
    expect(seen.at(-1)).toBe("e");
  });
  it("one that fails does not take the others with it", () => {
    const give = createGather(100), seen: string[] = [];
    give(() => seen.push("first"));
    give(() => { throw new Error("gone"); }); give(() => seen.push("last"));
    expect(() => vi.advanceTimersByTime(100)).toThrow("gone");
    vi.advanceTimersByTime(100);
    expect(seen).toEqual(["first", "last"]);
  });
});
