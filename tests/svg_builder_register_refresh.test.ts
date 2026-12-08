// svg_builder_register_refresh.test.ts — Register really refreshes from files
// (2026-12-01, user: "the app added them but cannot refresh if some small
// changes were added … by selecting templates it should refresh"). Four gaps:
// (1) an icon entry edited by NAME kept its old icon because the stale `id`
//     beside it won — the name a person typed wins when the two disagree;
// (2) a known file with no remembered fingerprint (or one the app believes is
//     its own) was never read — checking templates FORCES their files and their
//     artboards' files to be read again;
// (3) an edited file that is not valid JSON was skipped without a word;
// (4) valid metadata written outside the app is accepted as it arrives, and
//     ✓ Accept metadata accepts every valid draft of the selection at once.
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../src/lib/svgBuilder/config";
import type { FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { acceptAllValid } from "../src/lib/svgBuilder/metadata";
import { presetJsonOf, resolveIcons } from "../src/lib/svgBuilder/presetjson";
import { registerPlan, type FoundTemplate } from "../src/lib/svgBuilder/registerplan";
import { DEFAULT_SELECTION_RECIPE } from "../src/lib/svgBuilder/selection";
import { sigOf } from "../src/lib/svgBuilder/sheetsync";
import type { SheetTemplate } from "../src/lib/svgBuilder/templates";
import type { BuilderIconAsset } from "../src/lib/svgBuilder/types";

const asset = (id: string, name: string) => ({ id, name, label: name, base: name, suffix: "", category: "c", tags: [], svgPath: `${id}.svg` }) as unknown as BuilderIconAsset;
const ASSETS = [asset("p1", "apple"), asset("p2", "pear"), asset("p3", "plum")];
const tpl: SheetTemplate = { id: "t1", name: "T", config: DEFAULT_CONFIG, folder: "_artboard_sheets/tpl", created: "", updated: "2026-11-01T00:00:00.000Z" } as SheetTemplate;
const board = (patch: Partial<FinalArtboard> = {}): FinalArtboard => ({ id: "a1", templateId: "t1", name: "A", title: "OLD", subtitle: "", heroIconId: null, placedIds: ["p1"], lockedIds: [],
  metadata: null, created: "", updated: "", exportedAt: null, countedIds: [], overrides: {}, captionTexts: {}, folder: "_artboard_sheets/tpl/art", ...patch }) as FinalArtboard;
const sheetText = (title: string, icons: unknown[]) => JSON.stringify({ ...presetJsonOf({ name: title, config: { ...DEFAULT_CONFIG, banner: { ...DEFAULT_CONFIG.banner, title } },
  placedIds: [], lockedIds: [], seed: 1, recipe: DEFAULT_SELECTION_RECIPE, metadata: null, assets: ASSETS }), icons });
const found = (sheet: string | null, meta: string | null = null): FoundTemplate[] =>
  [{ folder: "_artboard_sheets/tpl", json: JSON.stringify({ config: DEFAULT_CONFIG }), modified: 0, artboards: [{ folder: "_artboard_sheets/tpl/art", sheet, meta }] }];
const input = (f: FoundTemplate[], more: object = {}) => ({ found: f, templates: [tpl], artboards: [board()], assets: ASSETS, now: "2026-12-01T00:00:00.000Z", newId: () => "x", ...more });

describe("an icon edited by name", () => {
  it("wins over the stale id left beside it", () => {
    expect(resolveIcons([{ name: "pear", id: "p1" }], ASSETS).ids).toEqual(["p2"]);
    expect(resolveIcons([{ name: "apple", id: "p1" }], ASSETS).ids).toEqual(["p1"]);
    expect(resolveIcons([{ name: "nobody", id: "p3" }], ASSETS).ids).toEqual(["p3"]); // a name that matches nothing: the id still stands
  });
});

describe("checking a template forces its files to be read", () => {
  const text = sheetText("NEW", [{ name: "pear" }]);

  it("a file the app holds as its own is not read by a plain Register", () => {
    const plan = registerPlan(input(found(text), { sig: () => sigOf(text) }));
    expect(plan.updated.artboards).toEqual([]);
  });

  it("…but is read when its template is forced — words and icons follow the file", () => {
    const plan = registerPlan(input(found(text), { sig: () => sigOf(text), force: new Set(["_artboard_sheets/tpl"]) }));
    expect(plan.updated.artboards).toEqual(["a1"]);
    expect(plan.artboards[0]).toMatchObject({ title: "NEW", placedIds: ["p2"] });
  });

  it("a known file with no fingerprint at all is read too when forced", () => {
    const plan = registerPlan(input(found(text), { sig: () => undefined, force: new Set(["_artboard_sheets/tpl"]) }));
    expect(plan.artboards[0].title).toBe("NEW");
  });
});

describe("an edited file that cannot be read", () => {
  it("is reported by its path instead of being skipped silently", () => {
    const plan = registerPlan(input(found("{ not json"), { sig: () => "1:1" }));
    expect(plan.unreadable).toEqual(["_artboard_sheets/tpl/art/sheet.json"]);
    expect(plan.updated.artboards).toEqual([]);
  });
});

describe("accept every valid draft at once", () => {
  const valid = { title: "Asian noodle soup bowl icon set", description: "Healthy enjoyment of hot meals. Bowls contain noodles steam and chopsticks",
    tags: ["icon", "pictogram", "vector", "stroke", "line", "editable", "web", "noodles", "bowl", "steam", "soup"] };
  const draft = (fields: object, state = "draft") => ({ ...fields, state, validation: null, fingerprint: "" }) as never;

  it("accepts the valid drafts of the given artboards; an invalid one is MARKED invalid with its reasons (2026-12-08) and never blocks the others", () => {
    const list = [board({ id: "a1", metadata: draft(valid) }), board({ id: "a2", metadata: draft({ title: "x", description: "", tags: [] }) }),
      board({ id: "a3", metadata: draft(valid, "accepted") }), board({ id: "a4", metadata: null }), board({ id: "a5", metadata: draft(valid) })];
    const out = acceptAllValid(list, ["a1", "a2", "a3", "a4"]);
    expect(out.accepted).toBe(1);
    expect(out.invalid).toBe(1);
    expect(out.artboards.map((a) => a.metadata?.state ?? null)).toEqual(["accepted", "invalid", "accepted", null, "draft"]);
    expect(out.invalidIds).toEqual(["a2"]);
    expect(out.artboards[1].metadata?.validation?.errors.length).toBeGreaterThan(0);
    expect(out.artboards[1].metadata?.title).toBe("x"); // its text is kept as typed
  });
});
