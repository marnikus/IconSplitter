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
import { artboardConfig, newArtboard } from "../src/lib/svgBuilder/artboards";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { artboardFromSheet, artboardSheetJson, sameArtboard } from "../src/lib/svgBuilder/sheetsync";
import { newTemplate } from "../src/lib/svgBuilder/templates";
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
    expect(read({ iconOrder: "drawn", icons: [null, null, { id: "i2" }, { id: "i3" }] }).slice(2, 4)).toEqual(["i2", "i3"]); // drawn cells, two empty first: no icon at the big icon's own cell
  });

  // 2026-12-01, the user's second try: another tool filled the app's own file (which said "drawn") with 21 by-cell
  // entries and kept the mark. The app believed the mark, cut the list at 18 and saved the cut list back.
  it("a by-cell list that still carries the app's old \"drawn\" mark is read by cell — all 18 icons, none cut", () => {
    const ids = read({ iconOrder: "drawn", icons: byCell });
    expect(real(ids)).toHaveLength(18);
    expect(ids.slice(0, 3)).toEqual(["i2", "i3", "i4"]);
    expect(ids[17]).toBe("i20");
  });

  it("the other way round: 18 icons listed one per DRAWN cell in a file that says \"cells\" — an icon stands where a by-cell list must be empty, so it is drawn", () => {
    const drawn = Array.from({ length: 18 }, (_, k) => ({ id: `i${k}` }));
    const ids = read({ iconOrder: "cells", icons: drawn });
    expect(real(ids)).toHaveLength(18);
    expect(ids.slice(0, 2)).toEqual(["i0", "i1"]);
  });

  it("the file the cut left behind (18 entries, null at 0, 1, 8, marked \"drawn\") opens with its 15 icons in their own cells", () => {
    const ids = read({ iconOrder: "drawn", icons: byCell.slice(0, 18) });
    expect(ids.slice(0, 15)).toEqual(["i2", "i3", "i4", "i5", "i6", "i7", "i9", "i10", "i11", "i12", "i13", "i14", "i15", "i16", "i17"]);
  });
});

describe("what the app writes", () => {
  it("is one entry per GRID cell, marked so, and reads back exactly — an edit that keeps the mark keeps the form", () => {
    const placed = ["~empty:0", "~empty:1", "i2", "i3", "i4", "i5", "i6", "i7", "~empty:2", "i9"];
    const json = presetJsonOf({ name: "S", config: MERGED, placedIds: placed, lockedIds: [], seed: 1, recipe: DEFAULT_SELECTION_RECIPE, metadata: null, assets: ASSETS });
    expect(json.iconOrder).toBe("cells");
    const icons = json.icons as ({ id: string } | null)[];
    expect([icons[0], icons[1], icons[8]]).toEqual([null, null, null]); // under the big icon
    expect(icons[7]?.id).toBe("i5"); // the big icon, at the cell that gives it
    expect(icons[4]?.id).toBe("i2"); // the third drawn cell is grid cell 4
    const back = read(json);
    expect(back.map((id) => (isEmptySlot(id) ? "" : id))).toEqual(placed.map((id) => (isEmptySlot(id) ? "" : id)));
  });

  it("a grid without a big icon is read as before", () => {
    const r = readPresetJson(JSON.stringify({ icons: [null, { id: "i1" }, { id: "i2" }] }), DEFAULT_CONFIG, ASSETS);
    expect(r.ok && r.preset.placedIds?.slice(1)).toEqual(["i1", "i2"]);
  });
});

// 2026-12-01, the user's third try: the file was refilled with 21 icons AND `"merges": []`. The big icon belongs
// to the TEMPLATE — an artboard cannot drop it (the override is not even stored) — so the app read 21 icons for a
// plain grid and then drew them on the merged one: shifted, three cut, empty cells elsewhere.
describe("a sheet.json that drops its template's big icon", () => {
  const tpl = newTemplate(parseSheetConfig(MERGED), [], "2026-12-01T00:00:00.000Z", "tpl-m");
  const board = newArtboard(tpl, [], { now: "t", id: "art-m", placedIds: [] });
  const file = (merges: unknown) => JSON.stringify({ iconOrder: "cells", config: { grid: { columns: 7, rows: 3, merges } }, icons: Array.from({ length: 21 }, (_, pos) => ({ id: `i${pos}` })) });

  it("keeps the template's big icon: 18 icons, each in its own cell, the big one from its own cell — nothing shifted, no empty cell", () => {
    const read = artboardFromSheet(board, tpl, file([]), ASSETS)!;
    expect(artboardConfig(tpl, read.artboard).grid.merges).toHaveLength(1);
    expect(read.artboard.overrides).toEqual({});
    expect(read.artboard.placedIds).toEqual(["i2", "i3", "i4", "i5", "i6", "i7", "i9", "i10", "i11", "i12", "i13", "i14", "i15", "i16", "i17", "i18", "i19", "i20"]);
    expect(read.overflow).toBe(0);
  });

  it("the same when the file moves the big icon elsewhere", () => {
    const read = artboardFromSheet(board, tpl, file([{ col: 3, row: 0, pick: 0, strokeWidth: 2 }]), ASSETS)!;
    expect(read.artboard.placedIds.slice(0, 6)).toEqual(["i2", "i3", "i4", "i5", "i6", "i7"]);
  });
});

// 2026-12-01 (user): "make sure this 18 icon sheet with merge will be resaved correct — all 18 icons preserved, the
// big icon as well, no empty cell in the final." The user's INFRASTRUCTURE WORKS file as pasted: 21 entries one per
// grid cell, null at 0, 1 and 8, still marked "drawn", the last three icons by id only.
describe("the user's 18-icon sheet with a big icon, read and saved again", () => {
  const IDS = ["pair_40c30e01", "pair_d617ad1b", "pair_24016fab", "pair_7b31f055", "pair_d1f0575d", "pair_99383253", "pair_071c05b6", "pair_78a981bf", "pair_c8be2381",
    "pair_977c2b77", "pair_b6f95685", "pair_773669fe", "pair_e988339d", "pair_ef6ec7e9", "pair_6a6abba0", "pair_7ed2eed1", "pair_beeba06f", "pair_62730f11"];
  const cellsOf = () => { const rest = [...IDS]; return Array.from({ length: 21 }, (_, pos) => ([0, 1, 8].includes(pos) ? null : (rest.length > 3 ? { name: `n-${rest[0]}`, id: rest.shift()! } : { id: rest.shift()! }))); };
  const userFile = () => JSON.stringify({ format: "iconsplitter-sheet-preset", version: 2, name: "INFRASTRUCTURE WORKS",
    config: { grid: { columns: 7, rows: 3, merges: [{ col: 0, row: 0, pick: 2, strokeWidth: 5 }] } }, iconOrder: "drawn", icons: cellsOf(), lockedIcons: [] });
  const tpl = newTemplate(parseSheetConfig(MERGED), [], "2026-12-01T00:00:00.000Z", "tpl-u");
  const board = newArtboard(tpl, [], { now: "t", id: "art-u", placedIds: [] });
  const library = (known: readonly string[]) => known.map((id) => ({ ...asset(id), name: `n-${id}` }) as BuilderIconAsset);
  const save = (a: typeof board, assets: readonly BuilderIconAsset[]) => artboardSheetJson(a, tpl, { assets, seed: 2841, recipe: DEFAULT_SELECTION_RECIPE });

  for (const [what, known] of [["every icon in the library", IDS], ["the last three icons not in the library right now", IDS.slice(0, 15)]] as const) {
    it(`${what}: 18 icons on 18 drawn cells, the big icon its own, no empty cell — and the saved file reads back the same`, () => {
      const assets = library(known);
      const read = artboardFromSheet(board, tpl, userFile(), assets)!;
      expect(read.artboard.placedIds).toEqual(IDS); // in order: five of row one, the big icon (cell 7), then the rest
      expect(read.artboard.placedIds[5]).toBe("pair_99383253"); // download-icon-14 at the big icon's cell
      expect(read.overflow).toBe(0);
      expect(artboardConfig(tpl, read.artboard).grid.merges).toEqual([{ col: 0, row: 0, pick: 2, strokeWidth: 5 }]);

      const saved = save(read.artboard, assets) as { iconOrder: string; icons: ({ id: string } | null)[]; config: SheetConfig };
      expect(saved.iconOrder).toBe("cells");
      expect(saved.config.grid.merges).toHaveLength(1);
      expect(saved.icons).toHaveLength(21);
      expect(saved.icons.map((x, pos) => (x === null ? pos : null)).filter((x) => x !== null)).toEqual([0, 1, 8]); // empty only under the big icon
      expect(saved.icons.filter((x) => x !== null).map((x) => x!.id)).toEqual(IDS);
      expect(saved.icons[7]?.id).toBe("pair_99383253");

      const again = artboardFromSheet(read.artboard, tpl, JSON.stringify(saved), assets)!;
      expect(again.artboard.placedIds).toEqual(IDS);
      expect(sameArtboard(again.artboard, read.artboard, tpl)).toBe(true); // nothing to write a second time
      expect(JSON.stringify(save(again.artboard, assets))).toBe(JSON.stringify(saved)); // saving again changes nothing
    });
  }
});
