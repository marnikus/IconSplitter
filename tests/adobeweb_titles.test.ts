// @vitest-environment node
// Shortening a title Adobe refuses (over 200 characters): whole words leave from
// its end, never a half word, never an empty title.

import { describe, expect, it } from "vitest";
import { ADOBE_TITLE_MAX, shortenTitle } from "../tools/bridge/adobeweb/titles.mjs";

describe("shortenTitle", () => {
  it("leaves a title that fits exactly as it is", () => {
    const fits = "a".repeat(ADOBE_TITLE_MAX);
    expect(shortenTitle(fits)).toBe(fits);
    expect(shortenTitle("Apple and carrot")).toBe("Apple and carrot");
  });

  it("removes whole words from the end until it fits", () => {
    const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
    const short = shortenTitle(long);
    expect(short.length).toBeLessThanOrEqual(200);
    expect(short.length).toBeGreaterThan(180);
    expect(long.startsWith(`${short} `)).toBe(true);
  });

  it("keeps a word that ends exactly at the limit", () => {
    expect(shortenTitle("one two three", 7)).toBe("one two");
  });

  it("does not end on a comma, a dash or a joining word", () => {
    expect(shortenTitle("Fresh apple, carrot and tomatoes", 24)).toBe("Fresh apple, carrot");
    expect(shortenTitle("Line icon of a heart with hands", 26)).toBe("Line icon of a heart");
    expect(shortenTitle("Fresh apple, – carrot", 15)).toBe("Fresh apple");
  });

  it("cuts one endless word, without splitting an emoji", () => {
    expect(shortenTitle("x".repeat(250))).toHaveLength(200);
    expect(shortenTitle("🍎".repeat(10), 5)).toBe("🍎🍎");
  });

  it("never returns nothing for a title made of joining words", () => {
    expect(shortenTitle("and the of with", 7)).toBe("and the");
  });
});
