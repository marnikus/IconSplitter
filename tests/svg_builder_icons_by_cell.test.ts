// svg_builder_icons_by_cell.test.ts — sheet.json icons on a grid with a big 2 × 2
// icon (2026-12-01, user: "the json was updated and has all icons, but the app
// cannot read all icons correctly … combined with templates with merged cells").
// The JSON instructions say "icons in cell order", so a person or an AI writes ONE
// ENTRY PER GRID CELL with null under the big icon. The app read every list as
// the DRAWN cells only: on the user's 7 × 3 sheet everything shifted by three —
// empty cells at the start, the last icons dropped. Both forms are read now:
// `iconOrder: "cells"` / `"drawn"` says which; without it, a list that is null
// at every cell under a big icon is by cell. The app writes `"drawn"`.
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../src/lib/svgBuilder/config";
import { presetJsonOf, readPresetJson } from "../src/lib/svgBuilder/presetjson";
import { DEFAULT_SELECTION_RECIPE } from "../src/lib/svgBuilder/selection";
import { isEmptySlot } from "../src/lib/svgBuilder/slots";
import type { BuilderIconAsset, SheetConfig } from "../src/lib/svgBuilder/types";

const asset = (id: string) => ({ id, name: id, label: id, base: id, suffix: "", category: "c", tags: [], svgPath: `${id}.svg` }) as unknown as BuilderIconAsset;
const ASSETS = Array.from({ length: 21 }, (_, i) => asset(`i${i}`));
/** 7 × 3 with a big icon over the first 2 × 2 cells, its icon from the bottom-left cell (the user's template). */
const MERGED: SheetConfig = { ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns: 7, rows: 3, merges: [{ col: 0, row: 0, pick: 2, strokeWidth: 5 }] } };
const read = (raw: object) => { const r = readPresetJson(JSON.stringify(raw), MERGED, ASSETS); if (!r.ok) throw new Error(r.error); return r.preset.placedIds ?? []; };
const real = (ids: readonly string[]) => ids.filter((id) => !isEmptySlot(id));

describe("icons listed one per grid cell, null under the big icon", () => {
  // cells 0, 1 and 8 are under the big icon; cell 7 gives it
  const byCell = Array.from({ length: 21 }, (_, pos) => ([0, 1, 8].includes(pos) ? null : { id: `i${pos}` }));

  it("all 18 drawn cells get their icon — none shifted, none dropped", () => {
    const ids = read({ icons: byCell });
    expect(real(ids)).toHaveLength(18);
    expect(ids.slice(0, 7)).toEqual(["i2", "i3", "i4", "i5", "i6", "i7", "i9"]); // the first row's five, the big one, then row two
    expect(ids[17]).toBe("i20");
  });

  it("the user's file: 18 entries, null at 0, 1 and 8 — 15 icons from the first cell on, the empty cells at the END", () => {
    const ids = read({ icons: byCell.slice(0, 18) });
    expect(real(ids)).toHaveLength(15);
    expect(ids.slice(0, 15).every((id) => !isEmptySlot(id))).toBe(true);
    expect(ids[5]).toBe("i7"); // the big icon is the one written at its own cell
  });

  it("`iconOrder` says it outright, whatever the list looks like", () => {
    const filled = Array.from({ length: 21 }, (_, pos) => ({ id: `i${pos}` })); // someone filled the hidden cells too
    expect(read({ iconOrder: "cells", icons: filled }).slice(0, 3)).toEqual(["i2", "i3", "i4"]);
    expect(read({ iconOrder: "drawn", icons: byCell.slice(0, 18) }).slice(2, 4)).toEqual(["i2", "i3"]); // as written: drawn cells, two empty first
  });
});

describe("what the app writes", () => {
  it("is marked as drawn cells and reads back exactly — also with empty cells where a by-cell list would have its nulls", () => {
    const placed = ["~empty:0", "~empty:1", "i2", "i3", "i4", "i5", "i6", "i7", "~empty:2", "i9"];
    const json = presetJsonOf({ name: "S", config: MERGED, placedIds: placed, lockedIds: [], seed: 1, recipe: DEFAULT_SELECTION_RECIPE, metadata: null, assets: ASSETS });
    expect(json.iconOrder).toBe("drawn");
    const back = read(json);
    expect(back.map((id) => (isEmptySlot(id) ? "" : id))).toEqual(placed.map((id) => (isEmptySlot(id) ? "" : id)));
  });

  it("a grid without a big icon is read as before", () => {
    const r = readPresetJson(JSON.stringify({ icons: [null, { id: "i1" }, { id: "i2" }] }), DEFAULT_CONFIG, ASSETS);
    expect(r.ok && r.preset.placedIds?.slice(1)).toEqual(["i1", "i2"]);
  });
});
