// svg_builder_batch_pick.test.ts — "＋ N Artboards" (2026-11-30): one click makes
// N full sheets of one template. Every icon in the batch is different (one style
// of an object at most), icons used least come first (saved + pending use), and
// on a tie the one least similar to the sheet's icons wins. A Style set template
// gives each artboard a different object in its styles. Only FULL artboards are
// made (2026-11-30, user): when the icons or styles run out, fewer artboards —
// `missing` says how many of those asked could not be made.
import { describe, expect, it } from "vitest";
import { batchSheets, styleSetSheets } from "../src/lib/svgBuilder/batchpick";

const ids = (...list: string[]) => list.map((id) => ({ id }));
const unit = (x: number, y: number) => { const n = Math.hypot(x, y); return new Float32Array([x / n, y / n]); };
const none = () => null;
const base = { uses: new Map<string, number>(), vectorOf: none, seed: 7 };
const flat = (sheets: string[][]) => sheets.flat();

describe("batchSheets", () => {
  it("fills every cell of every sheet; no icon twice in the batch", () => {
    const r = batchSheets({ ...base, assets: ids("a", "b", "c", "d", "e", "f"), count: 3, capacity: 2 });
    expect(r.sheets).toHaveLength(3);
    expect(r.sheets.every((s) => s.length === 2)).toBe(true);
    expect(new Set(flat(r.sheets)).size).toBe(6);
    expect(r.missing).toBe(0);
  });

  it("one style of an object at most — its other styles are the same object", () => {
    const r = batchSheets({ ...base, assets: ids("a", "a~wiggle", "a~bold", "b", "b~wiggle"), count: 2, capacity: 2 });
    const objects = flat(r.sheets).map((id) => id.split("~")[0]);
    expect(new Set(objects).size).toBe(objects.length);
    expect(r.sheets).toHaveLength(1); // two objects fill one sheet; no half sheet
    expect(r.missing).toBe(1);
  });

  it("icons used least come first", () => {
    const uses = new Map([["a", 5], ["b", 0], ["c", 2], ["d", 0]]);
    const r = batchSheets({ ...base, uses, assets: ids("a", "b", "c", "d"), count: 1, capacity: 3 });
    expect([...r.sheets[0]].sort()).toEqual(["b", "c", "d"]);
  });

  it("on equal use the icon least like the sheet's icons wins", () => {
    const v: Record<string, Float32Array> = { a: unit(1, 0), near: unit(1, 0.05), far: unit(0, 1) };
    const uses = new Map([["a", 0], ["near", 1], ["far", 1]]);
    const r = batchSheets({ ...base, uses, vectorOf: (id) => v[id] ?? null, assets: ids("near", "far", "a"), count: 1, capacity: 2 });
    expect(r.sheets[0]).toEqual(["a", "far"]);
  });

  it("excluded icons are skipped; only full sheets — the rest are counted as missing", () => {
    const r = batchSheets({ ...base, assets: ids("a", "b", "c", "d", "e"), excluded: ["b"], count: 3, capacity: 3 });
    expect(r.sheets).toHaveLength(1);
    expect(r.sheets[0]).toHaveLength(3);
    expect(flat(r.sheets)).not.toContain("b");
    expect(r.missing).toBe(2);
  });

  it("the same seed draws the same batch", () => {
    const input = { ...base, assets: ids("a", "b", "c", "d", "e", "f", "g"), count: 2, capacity: 3 };
    expect(batchSheets(input).sheets).toEqual(batchSheets(input).sheets);
  });
});

describe("styleSetSheets", () => {
  const lib = ids("apple", "apple~bold", "apple~wiggle", "pear", "pear~wiggle", "plum", "plum~wiggle", "kiwi");
  it("each artboard is a different object in its styles; every cell filled", () => {
    const r = styleSetSheets({ ...base, assets: lib, want: "all", count: 3, capacity: 2 });
    const objects = r.sheets.map((s) => s[0].split("~")[0]);
    expect(new Set(objects).size).toBe(3);
    expect(objects).not.toContain("kiwi"); // one style: cannot fill two cells
    expect(r.sheets.every((s) => s.length === 2)).toBe(true);
  });

  it("only objects with a style for every cell: 10 asked, fewer made, the rest missing", () => {
    const r = styleSetSheets({ ...base, assets: lib, want: "all", count: 10, capacity: 3 });
    expect(r.sheets).toEqual([["apple", "apple~bold", "apple~wiggle"]]);
    expect(r.missing).toBe(9);
  });

  it("the object used least comes first among equals; only the wanted styles", () => {
    const uses = new Map([["pear", 3], ["pear~wiggle", 1]]);
    const r = styleSetSheets({ ...base, uses, assets: lib, want: ["base", "wiggle"], count: 1, capacity: 2 });
    expect(r.sheets[0][0]).not.toBe("pear");
    expect(r.sheets[0].every((id) => !id.endsWith("~bold"))).toBe(true);
  });

  it("no object has enough styles → none made", () => {
    const r = styleSetSheets({ ...base, assets: ids("a", "a~w", "b"), want: "all", count: 5, capacity: 3 });
    expect(r.sheets).toEqual([]);
    expect(r.missing).toBe(5);
  });
});
