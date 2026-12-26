// svg_builder_batch_artboards.test.ts — the "＋ N Artboards" action (2026-11-30):
// the count beside ＋ Artboard is a remembered pref (1–50); N ≥ 2 makes N full
// artboards of the template in ONE undo step and opens the first; N = 1 keeps
// the single start artboard. The artboard limit clamps the batch.
import { describe, expect, it } from "vitest";
import { applyPresetConfig, DEFAULT_CONFIG } from "../src/lib/svgBuilder/config";
import { DEFAULT_SELECTION_RECIPE } from "../src/lib/svgBuilder/selection";
import type { FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { isEmptySlot } from "../src/lib/svgBuilder/slots";
import type { SheetConfig } from "../src/lib/svgBuilder/types";
import { addArtboards } from "../src/svgBuilder/actions/batchartboards";
import type { BuilderActionContext } from "../src/svgBuilder/actiontypes";
import { DEFAULT_BUILDER_PREFS, parseBuilderPrefs } from "../src/svgBuilder/prefsstore";

const IDS = ["a", "b", "c", "d", "e", "f", "g", "h", "a~w", "b~w", "c~w"];
const asset = (id: string) => ({ id, label: id, category: "food", tags: ["approved"], svgPath: `${id}.svg` });
const grid2 = (c: SheetConfig): SheetConfig => ({ ...c, grid: { ...c.grid, columns: 2, rows: 1 } });

function fakeCtx(addCount: number, config: SheetConfig = grid2(DEFAULT_CONFIG), artboards: FinalArtboard[] = []) {
  const assets = IDS.map(asset);
  const template = { id: "t1", name: "Plain", config, folder: null };
  const model: Record<string, unknown> = { config, seed: 1, lockedIds: [], excludedIds: [], artboards, templates: [template],
    recipe: { ...DEFAULT_SELECTION_RECIPE, mode: "random" }, prefs: { ...DEFAULT_BUILDER_PREFS, addCount },
    editingArtboardId: null, editingTemplateId: null, templateSel: { active: null, anchor: null, checked: [] },
    artboardSel: { active: null, anchor: null, checked: [] }, discovery: null, dirty: false };
  const pushed: unknown[] = [];
  const said: string[] = [];
  const ctx = {
    get model() { return model; }, assets, pickable: assets, profiles: [], index: new Map(), discovery: null,
    placedIds: [], layout: { capacity: 2 },
    dispatch: (patch: Record<string, unknown>) => Object.assign(model, patch),
    say: (m: string) => { said.push(m); }, hist: { push: (e: unknown) => pushed.push(e) },
    setChecked: () => undefined, setCheckedQuiet: () => undefined,
  } as unknown as BuilderActionContext;
  return { ctx, model, pushed, said };
}

const made = (model: Record<string, unknown>) => model.artboards as FinalArtboard[];
const icons = (a: FinalArtboard) => a.placedIds.filter((id) => !isEmptySlot(id));

describe("＋ N Artboards", () => {
  it("makes N full artboards with all-different icons, one undo step, the first opened", () => {
    const { ctx, model, pushed } = fakeCtx(3);
    const out = addArtboards(ctx, "t1");
    expect(out).toHaveLength(3);
    expect(made(model)).toHaveLength(3);
    expect(made(model).every((a) => icons(a).length === 2)).toBe(true);
    const all = made(model).flatMap(icons).map((id) => id.split("~")[0]);
    expect(new Set(all).size).toBe(6);
    expect(pushed).toHaveLength(1);
    expect(model.editingArtboardId).toBe(out[0]);
    expect(new Set(made(model).map((a) => a.name)).size).toBe(3);
  });

  it("a count of 1 keeps the single start artboard (one icon)", () => {
    const { ctx, model } = fakeCtx(1);
    expect(addArtboards(ctx, "t1")).toHaveLength(1);
    expect(icons(made(model)[0])).toHaveLength(1);
  });

  it("a Style set template: each artboard a different object in its styles", () => {
    const { ctx, model } = fakeCtx(2, grid2(applyPresetConfig(DEFAULT_CONFIG, "styles")));
    addArtboards(ctx, "t1");
    const objects = made(model).map((a) => icons(a).map((id) => id.split("~")[0]));
    expect(objects.every((o) => o.length === 2 && o[0] === o[1])).toBe(true);
    expect(objects[0][0]).not.toBe(objects[1][0]);
  });

  it("only full artboards: 10 asked, the library fills 4 — 4 made with a warning", () => {
    const { ctx, model, said } = fakeCtx(10);
    expect(addArtboards(ctx, "t1")).toHaveLength(4); // 8 different objects → 4 full sheets of 2
    expect(made(model).every((a) => icons(a).length === 2)).toBe(true);
    expect(said.join(" ")).toMatch(/only 4 of 10/i);
  });

  // 2026-12-26, user: "yes fix. do not count it": 3 × 2 cells with a big icon over 2 × 2 of them draw 3 icons, and 6 were picked
  it("a template with a big icon: as many icons as cells are drawn, so none is taken that nobody sees", () => {
    const big = (c: SheetConfig): SheetConfig => ({ ...c, grid: { ...c.grid, columns: 3, rows: 2, merges: [{ col: 0, row: 0, pick: 0, strokeWidth: 0 }] } });
    const { ctx, model, said } = fakeCtx(10, big(DEFAULT_CONFIG));
    expect(addArtboards(ctx, "t1")).toHaveLength(2); // 8 different objects → 2 full sheets of 3
    expect(made(model).map((a) => icons(a).length)).toEqual([3, 3]);
    expect(said.join(" ")).toMatch(/fill all 3 cells/);
    const one = fakeCtx(1, applyPresetConfig(DEFAULT_CONFIG, "styles"));
    const config = { ...applyPresetConfig(DEFAULT_CONFIG, "styles") }; config.grid = { ...config.grid, columns: 2, rows: 2, merges: [{ col: 0, row: 0, pick: 0, strokeWidth: 0 }] };
    const set = fakeCtx(1, config);
    addArtboards(one.ctx, "t1"); addArtboards(set.ctx, "t1");
    expect(icons(made(one.model)[0])).toHaveLength(2); // an object's two styles
    expect(icons(made(set.model)[0])).toHaveLength(1); // one drawn cell
  });

  it("there is no artboard limit (2026-12-08; was 400): a batch beside 399 listed artboards is made whole", () => {
    const full = Array.from({ length: 399 }, (_, i) => ({ id: `x${i}`, templateId: "t1", name: `x${i}`, placedIds: [], countedIds: [], overrides: {} }) as unknown as FinalArtboard);
    const { ctx, said } = fakeCtx(5, grid2(DEFAULT_CONFIG), full);
    expect(addArtboards(ctx, "t1").length).toBeGreaterThan(1);
    expect(said.join(" ")).not.toMatch(/limit|at most/i);
  });
});

describe("the count", () => {
  it("is remembered and validated: whole numbers 1–50, default 1", () => {
    expect(parseBuilderPrefs({}).addCount).toBe(1);
    expect(parseBuilderPrefs({ addCount: 12 }).addCount).toBe(12);
    expect(parseBuilderPrefs({ addCount: 0 }).addCount).toBe(1);
    expect(parseBuilderPrefs({ addCount: 99 }).addCount).toBe(1);
    expect(parseBuilderPrefs({ addCount: 2.5 }).addCount).toBe(1);
  });
});
