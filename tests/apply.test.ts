// @vitest-environment node
// apply.test.ts — the canonical undo/redo mutation path (design doc §3).
// Every tracked kind is applied here; a value that does not fit is refused so
// the history cursor can stay where it was.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyEntry, ENTRY_TYPES } from "../src/state/apply";
import { applyDecisionPatch } from "../src/selection/offline";
import { bindSvgReviewApplier } from "../src/svg/reviewundo";
import { pruneChecked as pruneSvgChecked } from "../src/svg/rowmodel";
import { pruneChecked as pruneUploadChecked } from "../src/upload/rowmodel";

// The decision branch writes real files; here we only assert the routing.
vi.mock("../src/selection/offline", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/selection/offline")>();
  return { ...actual, applyDecisionPatch: vi.fn(async () => true) };
});

const applyDecisionsSpy = vi.mocked(applyDecisionPatch);
import { getAppState, patchSvg, patchUpload, patchV2, patchView, resetAppStore, setAppState } from "../src/state/appstore";
import { getRowBadgeState, resetRowBadges } from "../src/upload/rowbadgestore";
import { DEFAULT_SESSION } from "../src/lib/session";
import { selectionPayloads } from "../src/lib/selectiondelta";
import { rememberListTargets } from "../src/state/listtargets";
import { DEFAULT_CONFIG } from "../src/lib/svgBuilder/config";
import { DEFAULT_SELECTION_RECIPE } from "../src/lib/svgBuilder/selection";
import { builderUndoPatchOf } from "../src/lib/svgBuilder/undo";
import { bindBuilderConfigApplier } from "../src/svgBuilder/undoBinding";
import { HISTORY_VERSION, type HistoryEntry } from "../src/lib/history";

beforeEach(() => {
  resetAppStore();
  resetRowBadges();
  applyDecisionsSpy.mockClear();
});

const entry = (type: string, ids: string[] = ["pair_a"]): HistoryEntry => ({
  id: "act", type, label: "Do it", at: "2026-10-01T12:00:00.000Z",
  origin: "selectionV2", ids, before: null, after: null, v: HISTORY_VERSION,
});

describe("applyEntry", () => {
  it("routes a decision through the selection apply path with the touched ids", async () => {
    const patch = { recs: [{ pair_id: "pair_a", source: "a.png", ai_result: null, decision: "approved" as const, reviewed_at: "t" }] };
    await expect(applyEntry(entry("decisions"), patch)).resolves.toBe(true);
    expect(applyDecisionsSpy).toHaveBeenCalledWith(["pair_a"], patch);
  });

  it("refuses a decision payload without records", async () => {
    await expect(applyEntry(entry("decisions"), { nope: 1 })).resolves.toBe(false);
    expect(applyDecisionsSpy).not.toHaveBeenCalled();
  });

  it("restores a selection together with its shift anchor", async () => {
    await expect(applyEntry(entry("checked"), { ids: ["a", "b"], anchor: "b" })).resolves.toBe(true);
    expect(getAppState().v2).toMatchObject({ checked: ["a", "b"], anchorId: "b" });
    await expect(applyEntry(entry("checked"), { ids: ["a", 3], anchor: null })).resolves.toBe(false);
    expect(getAppState().v2.checked).toEqual(["a", "b"]); // refused, so unchanged
  });

  it("still applies an entry recorded before the anchor existed", async () => {
    await expect(applyEntry(entry("checked"), ["c"])).resolves.toBe(true);
    expect(getAppState().v2).toMatchObject({ checked: ["c"], anchorId: null });
  });

  it("applies a new SVG checkbox entry only to SVG state, never to Selection V2", async () => {
    patchV2({ checked: ["v2_keep"], anchorId: "v2_keep" });
    await expect(applyEntry(entry("svgChecked", ["svg_a"]), { ids: ["svg_a"], active: "svg_a", anchor: "svg_a" })).resolves.toBe(true);
    expect(getAppState().svg).toEqual({ checked: ["svg_a"], activeId: "svg_a", anchorId: "svg_a" });
    expect(getAppState().v2).toMatchObject({ checked: ["v2_keep"], anchorId: "v2_keep" });
  });

  it("routes pre-fix checked entries from Generate SVG back to SVG, retaining old active target", async () => {
    patchSvg({ activeId: "svg_keep" });
    patchV2({ checked: ["v2_keep"] });
    const legacy = { ...entry("checked", ["svg_old"]), origin: "generateSvg" };
    await expect(applyEntry(legacy, { ids: ["svg_old"] })).resolves.toBe(true);
    expect(getAppState().svg).toEqual({ checked: ["svg_old"], activeId: "svg_keep", anchorId: null });
    expect(getAppState().v2.checked).toEqual(["v2_keep"]);
  });

  it("applies upload checkbox history to upload only, including the active target", async () => {
    patchUpload({ checked: ["upload_old"], activeId: "upload_old" });
    patchV2({ checked: ["v2_keep"] });
    await expect(applyEntry(entry("uploadChecked", ["upload_new"]), { ids: ["upload_new"], active: "upload_new", anchor: "upload_new" })).resolves.toBe(true);
    expect(getAppState().upload).toEqual({ checked: ["upload_new"], activeId: "upload_new", anchorId: "upload_new" });
    expect(getAppState().v2.checked).toEqual(["v2_keep"]);
    await expect(applyEntry(entry("uploadChecked"), { ids: ["invalid", 7] })).resolves.toBe(false);
    expect(getAppState().upload).toEqual({ checked: ["upload_new"], activeId: "upload_new", anchorId: "upload_new" });
  });

  it("a selection step never resurrects rows removed by a scan, and is not refused for them (2027-01-01: one such step blocked Undo for ever)", async () => {
    const rows = (...ids: string[]) => ids.map((id) => ({ source: { id } })) as unknown as Parameters<typeof pruneSvgChecked>[0];
    pruneSvgChecked(rows("svg_keep"));
    pruneUploadChecked(rows("upload_keep") as unknown as Parameters<typeof pruneUploadChecked>[0]);
    const both = (gone: string, keep: string) => ({ ids: [gone, keep], active: gone, anchor: gone });
    await expect(applyEntry(entry("svgChecked"), both("svg_removed", "svg_keep"))).resolves.toBe(true);
    await expect(applyEntry(entry("uploadChecked"), both("upload_removed", "upload_keep"))).resolves.toBe(true);
    expect(getAppState().svg).toMatchObject({ checked: ["svg_keep"], activeId: null, anchorId: null });
    expect(getAppState().upload).toMatchObject({ checked: ["upload_keep"], activeId: null, anchorId: null });
    const legacySvg = { ...entry("checked"), origin: "generateSvg" };
    await expect(applyEntry(legacySvg, { ids: ["svg_removed"] })).resolves.toBe(true);
    expect(getAppState().svg.checked).toEqual([]);
    pruneSvgChecked([]);
    await expect(applyEntry(entry("svgChecked"), both("svg_removed", "svg_keep"))).resolves.toBe(true);
    expect(getAppState().svg).toMatchObject({ checked: [], activeId: null, anchorId: null });
  });

  it("restores the SVG warning review status used by W and the row button", async () => {
    const seen: unknown[] = [];
    const unbind = bindSvgReviewApplier(async (patch) => { seen.push(patch); return patch.recs.length > 0; });
    const patch = { recs: [{ id: "svg_a", version: 1, review: "needs-review" }] };
    try {
      await expect(applyEntry(entry("svgReview", ["svg_a"]), patch)).resolves.toBe(true);
      expect(seen).toEqual([patch]);
    } finally { unbind(); }
  });

  it("applies only the view keys the entry carries", async () => {
    patchView({ zoom: "full" });
    await expect(applyEntry(entry("view"), { filter: DEFAULT_SESSION.selection.filter })).resolves.toBe(true);
    expect(getAppState().view.zoom).toBe("full"); // untouched by a filter entry
    expect(getAppState().view.filter).toEqual(DEFAULT_SESSION.selection.filter);
  });

  it("re-selects a row and clears it again", async () => {
    await applyEntry(entry("view"), { selectedId: "pair_b" });
    expect(getAppState().view.selectedId).toBe("pair_b");
    await applyEntry(entry("view"), { selectedId: null });
    expect(getAppState().view.selectedId).toBeNull();
  });

  it("refuses a view value it recognises nothing in", async () => {
    await expect(applyEntry(entry("view"), { mystery: true })).resolves.toBe(false);
    await expect(applyEntry(entry("view"), "x")).resolves.toBe(false);
  });

  it("clamps restored prefs into the slider range", async () => {
    await expect(applyEntry(entry("prefs"), { mode: "compare", thumbHeight: 9999 })).resolves.toBe(true);
    expect(getAppState().prefs).toEqual({ mode: "compare", thumbHeight: 800 });
    await expect(applyEntry(entry("prefs"), [])).resolves.toBe(false);
  });

  it("restores sheets settings through the same validator as a restart", async () => {
    setAppState({ sheets: { padding: 0, size: 0, transparent: false } });
    await expect(applyEntry(entry("sheets"), { padding: 12, size: 1024, transparent: true })).resolves.toBe(true);
    expect(getAppState().sheets).toEqual({ padding: 12, size: 1024, transparent: true });
    await expect(applyEntry(entry("sheets"), null)).resolves.toBe(false);
  });

  it("restores upload row badges from a history payload", async () => {
    const after = { v: 1 as const, catalog: [{ id: "rb1", name: "Priority", color: "#ff5b7e" }], assigned: { pair_a: ["rb1"] } };
    await expect(applyEntry(entry("uploadRowBadges"), after)).resolves.toBe(true);
    expect(getRowBadgeState().catalog[0].name).toBe("Priority");
    await expect(applyEntry(entry("uploadRowBadges"), { v: 9 })).resolves.toBe(false);
  });

  it("restores stockUploadChecked list state from a history payload", async () => {
    await expect(applyEntry(
      entry("stockUploadChecked", ["export::icon_01"]),
      { ids: ["export::icon_01"], active: "export::icon_01", anchor: "export::icon_01" },
    )).resolves.toBe(true);
    expect(getAppState().stockUpload).toEqual({
      checked: ["export::icon_01"], activeId: "export::icon_01", anchorId: "export::icon_01",
    });
    await expect(applyEntry(entry("stockUploadChecked"), "invalid")).resolves.toBe(false);
  });

  it("restores builderChecked through the shared selection delta", async () => {
    const before = { checked: [], anchor: null, active: null };
    const after = { checked: ["asset_a"], anchor: "asset_a", active: "asset_a" };
    const payload = selectionPayloads(before, after).after;
    rememberListTargets("svgBuilder", ["asset_a"]);
    await expect(applyEntry(entry("builderChecked", ["asset_a"]), payload)).resolves.toBe(true);
    expect(getAppState().builder.checked).toEqual(["asset_a"]);
  });

  it("restores builderConfig through the one bound applier", async () => {
    const unbind = bindBuilderConfigApplier((patch) => patch.config.artboard.width === DEFAULT_CONFIG.artboard.width);
    const patch = builderUndoPatchOf({ config: DEFAULT_CONFIG, seed: 3, lockedIds: [], recipe: DEFAULT_SELECTION_RECIPE });
    await expect(applyEntry(entry("builderConfig"), patch)).resolves.toBe(true);
    unbind();
  });

  it("refuses a kind it does not know instead of guessing", async () => {
    await expect(applyEntry(entry("deleteFiles"), { all: true })).resolves.toBe(false);
    expect(ENTRY_TYPES).toEqual(["decisions", "checked", "batchChecked", "svgChecked", "uploadChecked", "stockUploadChecked", "view", "prefs", "sheets", "svgReview", "uploadSettings", "uploadRowBadges", "svgEdit", "builderChecked", "builderConfig", "builderSvgEdit", "builderArtboards", "builderRows", "svgVersionRemove", "svgPasteOverwrite", "stockFactories", "libraryFiles", "libraryGroups", "iconParts", "creativePrices"]);
  });
});

it('does not resurrect removed sidebar state from old view history, but keeps V2 comparison changes', async () => {
  const legacy = { ...entry('view'), origin: 'selection' };
  const before = getAppState().view;
  await expect(applyEntry(legacy, { collapsed: true })).resolves.toBe(false);
  expect(getAppState().view).toBe(before);
  await expect(applyEntry(legacy, { collapsed: true, zoom: 'full' })).resolves.toBe(true);
  expect(getAppState().view.zoom).toBe('full');
  expect(getAppState().view).not.toHaveProperty('collapsed');
});
