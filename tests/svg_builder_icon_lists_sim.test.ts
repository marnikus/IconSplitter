// svg_builder_icon_lists_sim.test.ts — every sheet shape, not one user's sheet
// (2026-12-01, user: "it could always be a different sheet, with one or many
// merged cells, in different positions, with a different number of rows — make
// it robust and simulate all options"). Grids 2…8 columns × 2…5 rows; no big
// icon, one at EVERY position with every pick, two and three at once, plus
// merges the grid ignores (out of bounds, overlapping). For each: full sheets
// and sheets with empty cells, written the app's way, one entry per grid cell,
// one entry per drawn cell, with every `iconOrder` mark a file can carry.
// The test has its OWN idea of the grid (`shape`), so it does not grade the
// code with the code.
import { describe, expect, it } from "vitest";
import { newArtboard } from "../src/lib/svgBuilder/artboards";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { presetJsonOf, readPresetJson } from "../src/lib/svgBuilder/presetjson";
import { DEFAULT_SELECTION_RECIPE } from "../src/lib/svgBuilder/selection";
import { artboardFromSheet, artboardSheetJson, sameArtboard } from "../src/lib/svgBuilder/sheetsync";
import { isEmptySlot } from "../src/lib/svgBuilder/slots";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import type { BuilderIconAsset, SheetConfig } from "../src/lib/svgBuilder/types";

type Merge = { col: number; row: number; pick: number; strokeWidth: number };
interface Shape { columns: number; rows: number; merges: Merge[]; covered: Set<number>; sources: number[]; visible: number[] }
type Ref = { id: string } | null;

const asset = (id: string) => ({ id, name: id, label: id, base: id, suffix: "", category: "c", tags: [], svgPath: `${id}.svg` }) as unknown as BuilderIconAsset;
const ASSETS = Array.from({ length: 48 }, (_, i) => asset(`i${i}`));

/** The test's own grid: which cells a big icon hides, which cell gives it, which cells are drawn. */
function shape(columns: number, rows: number, merges: Merge[]): Shape {
  const taken = new Set<number>(), covered = new Set<number>(), sources: number[] = [];
  for (const m of merges) {
    if (m.col + 1 >= columns || m.row + 1 >= rows) continue;
    const tl = m.row * columns + m.col, cells = [tl, tl + 1, tl + columns, tl + columns + 1];
    if (cells.some((c) => taken.has(c))) continue;
    cells.forEach((c) => taken.add(c));
    sources.push(cells[m.pick]);
    cells.filter((c) => c !== cells[m.pick]).forEach((c) => covered.add(c));
  }
  const visible = Array.from({ length: columns * rows }, (_, i) => i).filter((i) => !covered.has(i));
  return { columns, rows, merges, covered, sources, visible };
}

/** A small repeatable random source. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Every merge layout tried on one grid size. */
function layouts(columns: number, rows: number): Merge[][] {
  const out: Merge[][] = [[]];
  const all: Merge[] = [];
  for (let row = 0; row + 1 < rows; row++) for (let col = 0; col + 1 < columns; col++) for (let pick = 0; pick < 4; pick++) all.push({ col, row, pick, strokeWidth: pick });
  all.forEach((m) => out.push([m]));
  const rand = rng(columns * 100 + rows);
  for (let n = 0; n < 24; n++) out.push(Array.from({ length: 2 + (n % 3) }, () => all[Math.floor(rand() * all.length)])); // two to four; overlapping ones are ignored by the grid
  out.push([{ col: columns - 1, row: 0, pick: 0, strokeWidth: 0 }, { col: 0, row: rows - 1, pick: 1, strokeWidth: 0 }, all[0]]); // out of bounds twice, then a real one
  return out;
}

const SHAPES: Shape[] = [];
for (let columns = 2; columns <= 8; columns++) for (let rows = 2; rows <= 5; rows++) for (const merges of layouts(columns, rows)) SHAPES.push(shape(columns, rows, merges));

const configOf = (s: Shape): SheetConfig => parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns: s.columns, rows: s.rows, merges: s.merges } });

/** What is on the drawn cells, "" = empty, trailing empty cells dropped. */
const drawnKey = (ids: readonly (string | null)[]) => { const out = ids.map((id) => (id === null || isEmptySlot(id) ? "" : id)); while (out.length > 0 && out[out.length - 1] === "") out.pop(); return out.join(","); };

/** The sheets tried on one grid: full, random gaps, and the awkward ones (gaps where a by-cell list has its nulls, an empty big icon, an empty start, an empty end). */
function sheets(s: Shape, seed: number): (string | null)[][] {
  const n = s.visible.length, full = Array.from({ length: n }, (_, k) => `i${k}`), rand = rng(seed);
  const gaps = (empty: (k: number) => boolean) => full.map((id, k) => (empty(k) ? null : id));
  const bigAt = new Set(s.sources.map((p) => s.visible.indexOf(p)));
  return [
    full,
    gaps(() => rand() < 0.3), gaps(() => rand() < 0.6), gaps(() => rand() < 0.1),
    gaps((k) => s.covered.has(k)), // empty exactly where a by-cell list is empty
    gaps((k) => bigAt.has(k)), // every big icon empty
    gaps((k) => k < 2), gaps((k) => k >= n - 3), gaps((k) => k !== 0), gaps(() => true),
  ];
}

const refsOf = (drawn: readonly (string | null)[]): Ref[] => drawn.map((id) => (id === null ? null : { id }));
/** The same sheet, one entry per grid cell: null under a big icon (or a filler icon there). */
function byCell(s: Shape, drawn: readonly (string | null)[], filler: boolean): Ref[] {
  const at = new Map(s.visible.map((pos, k) => [pos, drawn[k] ?? null]));
  return Array.from({ length: s.columns * s.rows }, (_, pos) => (s.covered.has(pos) ? (filler ? { id: `i${40 + (pos % 8)}` } : null) : (at.get(pos) === null || at.get(pos) === undefined ? null : { id: at.get(pos)! })));
}
const trimmed = (refs: readonly Ref[]) => { const out = [...refs]; while (out.length > 0 && out[out.length - 1] === null) out.pop(); return out; };

function read(s: Shape, icons: unknown, iconOrder?: unknown): string {
  const r = readPresetJson(JSON.stringify(iconOrder === undefined ? { icons } : { icons, iconOrder }), configOf(s), ASSETS);
  if (!r.ok) throw new Error(r.error);
  return drawnKey(r.preset.placedIds ?? []);
}
const where = (s: Shape) => `${s.columns}×${s.rows} merges ${JSON.stringify(s.merges.map((m) => [m.col, m.row, m.pick]))}`;
const MARKS = [undefined, "cells", "drawn", "DRAWN", 7, null];

/** Runs `check` over every shape and sheet; fails with the first few places it went wrong and how many. */
function everywhere(check: (s: Shape, drawn: (string | null)[]) => string | null): { tried: number } {
  const wrong: string[] = [];
  let tried = 0;
  SHAPES.forEach((s, i) => sheets(s, i + 1).forEach((drawn) => { tried += 1; const said = check(s, drawn); if (said !== null) wrong.push(`${where(s)} sheet [${drawnKey(drawn)}]: ${said}`); }));
  expect(wrong.slice(0, 5), `${wrong.length} of ${tried} wrong`).toEqual([]);
  return { tried };
}

describe("every grid, every big-icon layout", () => {
  it("covers thousands of sheets, hundreds of them with two or more big icons", () => {
    expect(SHAPES.length).toBeGreaterThan(1800);
    expect(SHAPES.filter((s) => s.sources.length >= 2).length).toBeGreaterThan(300);
    expect(SHAPES.filter((s) => s.sources.length >= 3).length).toBeGreaterThan(50);
  });

  it("what the app saves reads back exactly — any empty cells, any layout — and is one entry per grid cell, empty under big icons", () => {
    everywhere((s, drawn) => {
      const placed = drawn.map((id, k) => id ?? `~empty:${k}`);
      const json = presetJsonOf({ name: "S", config: configOf(s), placedIds: placed, lockedIds: [], seed: 1, recipe: DEFAULT_SELECTION_RECIPE, metadata: null, assets: ASSETS }) as { iconOrder: string; icons: Ref[] };
      if (json.iconOrder !== "cells") return `marked ${json.iconOrder}`;
      if (json.icons.length > s.columns * s.rows) return `${json.icons.length} entries`;
      if (json.icons.some((x, pos) => x !== null && s.covered.has(pos))) return "an icon under a big icon";
      const back = read(s, json.icons, json.iconOrder);
      return back === drawnKey(drawn) ? null : `read back [${back}]`;
    });
  });

  it("a FULL sheet is read right in every form and under every mark: per grid cell, per grid cell with filler icons under the big icons, per drawn cell", () => {
    everywhere((s, drawn) => {
      if (drawn.some((id) => id === null)) return null;
      const want = drawnKey(drawn);
      for (const mark of MARKS) {
        for (const [form, icons] of [["cells", byCell(s, drawn, false)], ["cells, trimmed", trimmed(byCell(s, drawn, false))], ["cells with fillers", byCell(s, drawn, true)], ["drawn", refsOf(drawn)]] as const) {
          const got = read(s, icons, mark);
          if (got !== want) return `${form}, mark ${String(mark)}: [${got}]`;
        }
      }
      return null;
    });
  });

  it("a sheet with EMPTY cells, one entry per grid cell at full length (null for every empty cell), is read right under every mark", () => {
    everywhere((s, drawn) => {
      const want = drawnKey(drawn);
      for (const mark of MARKS) {
        const got = read(s, byCell(s, drawn, false), mark);
        // without a big icon holding an icon and without the "cells" mark, nothing in the list says which form it is
        const told = mark === "cells" || s.sources.length === 0 || s.sources.some((p) => drawn[s.visible.indexOf(p)] !== null);
        if (told && got !== want) return `mark ${String(mark)}: [${got}]`;
      }
      return null;
    });
  });

  it("the same list cut after its last icon, marked \"cells\", is read right", () => {
    everywhere((s, drawn) => { const got = read(s, trimmed(byCell(s, drawn, false)), "cells"); return got === drawnKey(drawn) ? null : `[${got}]`; });
  });

  it("one entry per DRAWN cell with empty cells is read right — unless its gaps are exactly a by-cell list's, the one case no reader can tell", () => {
    let unclear = 0;
    const { tried } = everywhere((s, drawn) => {
      const list = trimmed(refsOf(drawn)), want = drawnKey(drawn);
      const asCells = drawnKey(s.visible.map((pos) => list[pos]?.id ?? null));
      if (asCells === want) return read(s, list, "drawn") === want ? null : "both forms agree, the reader does not";
      const iconUnderBig = [...s.covered].some((pos) => list[pos] !== null && list[pos] !== undefined);
      if (!iconUnderBig) { if (read(s, list, "drawn") !== want) unclear += 1; return null; }
      for (const mark of MARKS) { const got = read(s, list, mark); if (got !== want) return `mark ${String(mark)}: [${got}]`; }
      return null;
    });
    // measured 2026-12-01: 1843 of 18480, nearly all of them the sheet built on purpose with its gaps exactly there
    expect(unclear / tried).toBeLessThan(0.11); // and the app itself never writes this form
  });

  it("an entry that is no icon reference (a number, true, a list) is an empty cell — it never moves the icons after it", () => {
    const s = shape(4, 3, []);
    for (const junk of [7, true, ["x"], 0]) {
      expect(read(s, [{ id: "i0" }, junk, { id: "i2" }])).toBe("i0,,i2");
    }
  });
});

describe("a sheet file against its template, any layout: read, saved, read again", () => {
  it("the template's big icons are kept, every icon keeps its cell, and saving twice changes nothing", () => {
    const wrong: string[] = [];
    SHAPES.filter((_, i) => i % 7 === 0).forEach((s, i) => {
      const tpl = newTemplate(configOf(s), [], "2026-12-01T00:00:00.000Z", "tpl");
      const board = newArtboard(tpl, [], { now: "t", id: "art", placedIds: [] });
      const save = (a: typeof board) => JSON.stringify(artboardSheetJson(a, tpl, { assets: ASSETS, seed: 1, recipe: DEFAULT_SELECTION_RECIPE }));
      for (const drawn of sheets(s, i + 1).slice(0, 4)) {
        // the file as an outside tool leaves it: by cell, and its merges kept, dropped, or moved
        for (const merges of [s.merges, [], [{ col: 0, row: 0, pick: 3, strokeWidth: 1 }]]) {
          const file = JSON.stringify({ iconOrder: "cells", config: { grid: { columns: s.columns, rows: s.rows, merges } }, icons: byCell(s, drawn, false) });
          const first = artboardFromSheet(board, tpl, file, ASSETS);
          if (first === null) { wrong.push(`${where(s)}: unreadable`); continue; }
          const saved = save(first.artboard), again = artboardFromSheet(first.artboard, tpl, saved, ASSETS)!;
          const ok = drawnKey(first.artboard.placedIds) === drawnKey(drawn) && first.overflow === 0 && JSON.stringify(first.artboard.overrides) === "{}"
            && drawnKey(again.artboard.placedIds) === drawnKey(drawn) && sameArtboard(again.artboard, first.artboard, tpl) && save(again.artboard) === saved;
          if (!ok) wrong.push(`${where(s)} file merges ${JSON.stringify(merges)} sheet [${drawnKey(drawn)}] → [${drawnKey(first.artboard.placedIds)}] → [${drawnKey(again.artboard.placedIds)}]`);
        }
      }
    });
    expect(wrong.slice(0, 5), `${wrong.length} wrong`).toEqual([]);
  });
});
