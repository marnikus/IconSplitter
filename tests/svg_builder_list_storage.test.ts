// svg_builder_list_storage.test.ts — the saved list of final artboards keeps
// EVERY artboard (2026-12-08, user: "just registered the new artboard, but after
// restart it is gone and I should register it again after each restart").
// The list was cut to 400 entries on every save and every read. ＋ Artboard
// refused the 401st with a message, but 🗂 Register added it anyway — in memory
// only: the save dropped it without a word, so each restart lost it again.
// Second fault of the same kind: a save the browser refused (storage full) was
// swallowed. Now it is said, and stays said until a save works again.
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as store from "../src/batch/store";
import * as safe from "../src/state/safestorage";
import { listBackupsSettled, restoreNewerLists } from "../src/svgBuilder/listbackup";
import { dropDb } from "./helpers/idb";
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

beforeEach(async () => { await listBackupsSettled(); await dropDb(); localStorage.clear(); resetListSaveProblem(); });

/** What a restart brings back: localStorage's lists, replaced by the database's when those are newer. */
async function afterRestart(): Promise<{ templates: number; artboards: number }> {
  await listBackupsSettled();
  const templates = loadTemplates();
  const current = { templates, artboards: loadArtboards(new Set(templates.map((t) => t.id))) };
  const lists = (await restoreNewerLists(current)) ?? current;
  return { templates: lists.templates.length, artboards: lists.artboards.length };
}
/** localStorage is full for every key whose name holds `key` (the app's checked write answers "quota"). */
const fullFor = (key: string) => {
  const real = safe.writeKeyChecked;
  return vi.spyOn(safe, "writeKeyChecked").mockImplementation((k: string, v: string) => (k.includes(key) ? "quota" : real(k, v)));
};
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

// 2026-12-08, second report: "registration was not fixed… first restart reset it and I need to register all again".
// localStorage (about 5 MB for the whole app) refuses the save once it is full; a restart then brings back the last
// list that still fitted. The lists now also live in the browser's database, and the newer copy wins at start.
describe("a full localStorage no longer loses what was registered", () => {
  it("the user's case: 3 artboards saved, storage fills up, 12 more registered — all 15 are there after a restart", async () => {
    saveTemplates([tpl]);
    saveArtboards(many(3));
    fullFor("artboards");
    expect(saveArtboards(many(15))).toBe(false); // localStorage refused it…
    expect(loadArtboards(new Set([tpl.id]))).toHaveLength(3); // …and still holds the old list
    expect(await afterRestart()).toEqual({ templates: 1, artboards: 15 });
    expect(listSaveProblem()).toBeNull(); // nothing was lost, so nothing to warn about
  });

  it("a newly registered TEMPLATE refused by localStorage comes back too, with its artboards", async () => {
    saveTemplates([tpl]);
    saveArtboards(many(2));
    fullFor("svgBuilder");
    const second = { ...tpl, id: "tpl-2", name: "Second", folder: "_artboard_sheets/2026-12/2026-12-08/second" };
    saveTemplates([tpl, second]);
    saveArtboards([...many(2), { ...many(1)[0], id: "art-new", templateId: "tpl-2", name: "New sheet" }]);
    expect(await afterRestart()).toEqual({ templates: 2, artboards: 3 });
  });

  it("localStorage current: the database copy is not newer and nothing is replaced", async () => {
    saveTemplates([tpl]);
    saveArtboards(many(4));
    await listBackupsSettled();
    expect(await restoreNewerLists({ templates: [tpl], artboards: many(4) })).toBeNull();
  });

  it("a later good save wins over an older database copy", async () => {
    saveTemplates([tpl]);
    const spy = fullFor("artboards");
    saveArtboards(many(9));
    await listBackupsSettled();
    spy.mockRestore();
    saveArtboards(many(2)); // seven removed, and this time localStorage took it
    expect(await afterRestart()).toEqual({ templates: 1, artboards: 2 });
  });
});

describe("a save neither place takes is said, not swallowed", () => {
  it("storage full AND the database refusing: the problem stays until a save works", async () => {
    const spy = fullFor("artboards");
    const db = vi.spyOn(store, "idbPut").mockResolvedValue(false);
    expect(saveArtboards(many(3))).toBe(false);
    await listBackupsSettled();
    await Promise.resolve();
    expect(listSaveProblem()).toMatch(/artboards.*could not be saved.*full/i);
    spy.mockRestore();
    db.mockRestore();
    expect(saveArtboards(many(3))).toBe(true);
    expect(listSaveProblem()).toBeNull();
  });

  it("a good save says nothing", () => {
    expect(saveTemplates([tpl])).toBe(true);
    expect(listSaveProblem()).toBeNull();
  });
});
