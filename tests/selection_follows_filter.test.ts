// selection_follows_filter.test.ts — the selection a bulk action works on is
// the checked rows that are SHOWN (2026-12-08, user: "the filter narrows the
// list to 200 items but the selection is still 1000, and I must deselect
// first"). Checks on rows a filter hides are kept, but they are not counted and
// no button acts on them; they count again when the filter shows the rows.
import { describe, expect, it } from "vitest";
import { shownChecks } from "../src/lib/reviewselect";
import { randomSelectionPool } from "../src/lib/randomselect";

describe("the checks that are shown", () => {
  it("leaves out the checks a filter hides, in checked order", () => {
    expect(shownChecks(["c", "hidden", "a"], ["a", "b", "c"])).toEqual(["c", "a"]);
    expect(shownChecks(["hidden"], ["a"])).toEqual([]);
    expect(shownChecks([], ["a"])).toEqual([]);
  });

  it("is the same list when nothing is hidden (no needless re-render)", () => {
    const checked = ["a", "b"];
    expect(shownChecks(checked, ["a", "b", "c"])).toBe(checked);
  });

  it("Select random draws from the shown rows only", () => {
    const visible = ["a", "b"];
    expect(randomSelectionPool(visible, shownChecks(["hidden"], visible))).toEqual(["a", "b"]);
    expect(randomSelectionPool(visible, shownChecks(["hidden", "b"], visible))).toEqual(["b"]);
  });
});
