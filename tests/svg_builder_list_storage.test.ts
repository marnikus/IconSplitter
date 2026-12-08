// svg_builder_list_storage.test.ts — the saved list of final artboards keeps
// EVERY artboard (2026-12-08, user: "just registered the new artboard, but after
// restart it is gone and I should register it again after each restart").
// The list was cut to 400 entries on every save and every read. ＋ Artboard
// refused the 401st with a message, but 🗂 Register added it anyway — in memory
// only: the save dropped it without a word, so each restart lost it again.
// Second fault of the same kind: a save the browser refused (storage full) was
// swallowed. Now it is said, and stays said until a save works again.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard, parseArtboards, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { registerPlan } from "../src/lib/svgBuilder/registerplan";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { loadArtboards, saveArtboards } from "../src/svgBuilder/artboardstore";
import { listSaveProblem, resetListSaveProblem } from "../src/svgBuilder/listsaved";
import { loadTemplates, saveTemplates } from "../src/svgBuilder/templatestore";

const tpl = { ...newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "t0", "tpl-1"), folder: "_artboard_sheets/2026-12/2026-12-01/tpl" };
const many = (n: number): FinalArtboard[] => Array.from({ length: n }, (_, i) => ({
  ...newArtboard(tpl, [], { now: "t1", id: `art-${i}`, placedIds: ["a", "b"] }), name: `Sheet ${i}`, folder: `${tpl.folder}/artboard_${i}_x`,
}));

beforeEach(() => { localStorage.clear(); resetListSaveProblem(); });
afterEach(() => { vi.restoreAllMocks(); });

describe("the saved artboard list has no count limit", () => {
  it("parses every entry of a long list", () => {
    expect(parseArtboards(many(450))).toHaveLength(450);
  });

  it("450 artboards saved are 450 artboards after a restart", () => {
    saveArtboards(many(450));
    const back = loadArtboards(new Set([tpl.id]));
    expect(back).toHaveLength(450);
    expect(back[449].id).toBe("art-449");
  });

  it("the user's case: an artboard registered from its folder when 400 are already listed is still there after a restart", () => {
    const folder = `${tpl.folder}/artboard_900_new`;
    const plan = registerPlan({
      found: [{ folder: tpl.folder, json: "{}", modified: 1, artboards: [{ folder, sheet: null, meta: JSON.stringify({ v: 1, title: "New sheet", description: "", tags: [], state: "draft" }) }] }],
      templates: [tpl], artboards: many(400), assets: [], now: "2026-12-08T00:00:00.000Z", newId: (kind) => `${kind}-new`,
    });
    expect(plan.added.artboards).toBe(1);
    saveTemplates(plan.templates);
    saveArtboards(plan.artboards);
    const back = loadArtboards(new Set(loadTemplates().map((t) => t.id)));
    expect(back).toHaveLength(401);
    expect(back.some((a) => a.folder === folder)).toBe(true);
  });
});

describe("a save the browser refuses is said, not swallowed", () => {
  it("storage full: the save answers false and the problem stays until a save works", () => {
    const spy = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    expect(saveArtboards(many(3))).toBe(false);
    expect(listSaveProblem()).toMatch(/artboards.*could not be saved.*full/i);
    spy.mockRestore();
    expect(saveArtboards(many(3))).toBe(true);
    expect(listSaveProblem()).toBeNull();
  });

  it("a good save says nothing", () => {
    expect(saveTemplates([tpl])).toBe(true);
    expect(listSaveProblem()).toBeNull();
  });
});
