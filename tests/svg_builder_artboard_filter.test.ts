// svg_builder_artboard_filter.test.ts — the Final artboards filters of the SVG
// builder (2026-12-08, user: "add filters to the SVG builder, same as SVG to
// upload but with parameters that make sense here"): Metadata, Exported, Icons,
// File name and Search. The pure rule, and the view the list and its gestures use.
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import {
  DEFAULT_ARTBOARD_FILTER, isFilteringArtboards, matchesArtboard, parseArtboardFilter, type ArtboardFacts, type ArtboardFilter,
} from "../src/lib/svgBuilder/artboardfilter";
import { drawnCells, iconsShown } from "../src/lib/svgBuilder/artboardcells";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import type { SheetMetadata } from "../src/lib/svgBuilder/types";
import { artboardGroups, listedArtboardCount, visibleArtboards } from "../src/svgBuilder/artboardview";
import type { BuilderDiscovery } from "../src/svgBuilder/discovery";
import { clearUploadNamesInMemory, setUploadName } from "../src/upload/uploadnamestore";

const tpl = newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns: 4, rows: 1 } }), [], "t0", "tpl-1");
const meta = (state: SheetMetadata["state"], title = ""): SheetMetadata => ({ title, description: "", tags: ["cafe"], state, validation: null, fingerprint: null });
const board = (id: string, over: Partial<FinalArtboard> = {}): FinalArtboard => ({ ...newArtboard(tpl, [], { now: "t1", id, placedIds: ["a", "b", "c", "d"] }), name: `Sheet ${id}`, ...over });
const facts = (over: Partial<ArtboardFacts> = {}): ArtboardFacts => ({ cells: 4, uploadName: null, templateName: "Plain grid", ...over });
const filter = (over: Partial<ArtboardFilter>): ArtboardFilter => ({ ...DEFAULT_ARTBOARD_FILTER, ...over });

describe("the artboard filter rule", () => {
  it("nothing picked: every artboard passes, and the list is not filtering", () => {
    expect(isFilteringArtboards(DEFAULT_ARTBOARD_FILTER)).toBe(false);
    expect(matchesArtboard(board("1"), DEFAULT_ARTBOARD_FILTER, facts())).toBe(true);
  });

  it("Metadata: none (no metadata yet or still empty), draft, edited, invalid, accepted — any of the picked", () => {
    const none = board("1"), empty = board("2", { metadata: meta("empty") }), draft = board("3", { metadata: meta("draft") }), ok = board("4", { metadata: meta("accepted") });
    const pass = (f: ArtboardFilter) => [none, empty, draft, ok].filter((a) => matchesArtboard(a, f, facts())).map((a) => a.id);
    expect(pass(filter({ metadata: "none" }))).toEqual(["1", "2"]);
    expect(pass(filter({ metadata: "accepted" }))).toEqual(["4"]);
    expect(pass(filter({ metadata: ["none", "draft"] }))).toEqual(["1", "2", "3"]);
  });

  it("Exported: yes / not yet", () => {
    const out = board("1", { exportedAt: "2026-12-01T10:00:00.000Z" }), fresh = board("2");
    expect(matchesArtboard(out, filter({ exported: "yes" }), facts())).toBe(true);
    expect(matchesArtboard(fresh, filter({ exported: "yes" }), facts())).toBe(false);
    expect(matchesArtboard(fresh, filter({ exported: "no" }), facts())).toBe(true);
  });

  it("Icons: full, has empty cells, no icons — against the artboard's own cell count", () => {
    const full = board("1"), gaps = board("2", { placedIds: ["a", "~empty:1", "c", "~empty:2"] }), bare = board("3", { placedIds: [] });
    const pass = (f: ArtboardFilter) => [full, gaps, bare].filter((a) => matchesArtboard(a, f, facts())).map((a) => a.id);
    expect(pass(filter({ icons: "full" }))).toEqual(["1"]);
    expect(pass(filter({ icons: "gaps" }))).toEqual(["2"]);
    expect(pass(filter({ icons: "none" }))).toEqual(["3"]);
    expect(pass(filter({ icons: ["gaps", "none"] }))).toEqual(["2", "3"]);
  });

  it("File name: has an upload file name / still the working name", () => {
    const a = board("1");
    expect(matchesArtboard(a, filter({ fileName: "custom" }), facts({ uploadName: "Cafe_icons" }))).toBe(true);
    expect(matchesArtboard(a, filter({ fileName: "custom" }), facts())).toBe(false);
    expect(matchesArtboard(a, filter({ fileName: "work" }), facts())).toBe(true);
  });

  it("Search: name, banner title, id, template, upload file name, metadata title and tags — every word must be found", () => {
    const a = board("art-7", { title: "CYBERSECURITY CONTROLS", metadata: meta("accepted", "Protecting accounts") });
    const hit = (q: string) => matchesArtboard(a, filter({ search: q }), facts({ uploadName: "Cybersecurity_controls_line" }));
    expect(hit("cyber")).toBe(true);
    expect(hit("art-7")).toBe(true);
    expect(hit("plain grid")).toBe(true);
    expect(hit("controls_line")).toBe(true);
    expect(hit("protecting cafe")).toBe(true);
    expect(hit("breakfast")).toBe(false);
  });

  it("filters combine: every group must pass", () => {
    const a = board("1", { exportedAt: "x", metadata: meta("draft") });
    expect(matchesArtboard(a, filter({ exported: "yes", metadata: "draft" }), facts())).toBe(true);
    expect(matchesArtboard(a, filter({ exported: "yes", metadata: "accepted" }), facts())).toBe(false);
  });

  it("a stored filter is read field by field; anything unknown is the default (RULE 13)", () => {
    expect(parseArtboardFilter(null)).toEqual(DEFAULT_ARTBOARD_FILTER);
    expect(parseArtboardFilter({ created: { from: "2026-12-28", to: "2026-12-20" }, sort: "created-newest" })).toMatchObject({ created: { from: "2026-12-20", to: "2026-12-28" }, sort: "created-newest" });
    expect(parseArtboardFilter({ metadata: ["draft", "bogus"], exported: "maybe", icons: ["gaps", "none"], fileName: 7, search: "cafe" }))
      .toEqual({ metadata: "draft", exported: "all", icons: ["gaps", "none"], iconCount: "all", fileName: "all", search: "cafe", created: { from: null, to: null }, problemsOnly: false, changedOnly: false, sort: "template" });
  });
});

// 2026-12-26, user: "sorting of empty cells work incorrect- some of the filled but still are under filters": 7 × 3 cells
// with a big icon over 2 × 2 of them draw 18, and 18 icons were compared with 21.
describe("cells as they are drawn", () => {
  const big = newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns: 7, rows: 3, merges: [{ col: 0, row: 0, pick: 2, strokeWidth: 5 }] } }), [], "t0", "tpl-big");
  const icons = Array.from({ length: 18 }, (_, i) => `i${i}`);
  const sheet = (id: string, placedIds: string[]): FinalArtboard => ({ ...board(id, { placedIds }), templateId: big.id });
  const sheets = [
    sheet("full", icons), sheet("hole", icons.map((x, i) => (i === 4 ? "~empty:0" : x))), sheet("short", icons.slice(0, 17)),
    sheet("missing", [...icons.slice(0, 17), "gone"]), sheet("over", [...icons.slice(0, 17), "~empty:0", "i17"]), sheet("bare", []), sheet("away", ["gone"]),
  ];
  const library = { assets: icons.map((id) => ({ id })) } as unknown as BuilderDiscovery;
  const ids = (icons: ArtboardFilter["icons"], discovery: BuilderDiscovery | null) => visibleArtboards({
    templates: [big], templateSel: { active: big.id, anchor: null, checked: [] }, artboards: sheets, artboardFilter: filter({ icons }), discovery,
  }).map((a) => a.id);

  it("a big icon is one cell: 18 icons fill 7 × 3 with one of 2 × 2", () => {
    expect(drawnCells(big.config.grid)).toBe(18);
    expect(ids("full", library)).toEqual(["full"]);
  });

  it("an icon the library does not have leaves its cell empty, and one past the drawn cells fills none", () => {
    expect(ids("gaps", library)).toEqual(["hole", "short", "missing", "over", "away"]);
    expect(ids("none", library)).toEqual(["bare"]);
    expect(iconsShown(sheets[3], 18, new Set(icons))).toBe(17);
  });

  it("nothing read yet: no icon counts as missing", () => {
    expect(ids("full", null)).toEqual(["full", "missing"]);
  });
});

describe("the list the filter leaves", () => {
  const other = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [tpl.name], "t0", "tpl-2");
  const artboards = [
    board("a1", { exportedAt: "x" }), board("a2"),
    { ...board("b1"), templateId: other.id },
  ];
  const view = (artboardFilter: ArtboardFilter) => ({
    templates: [tpl, other], templateSel: { active: null, anchor: null, checked: [tpl.id, other.id] }, artboards, artboardFilter,
  });
  beforeEach(() => { localStorage.clear(); clearUploadNamesInMemory(); });

  it("no filter: every artboard of the shown templates, and a template with none keeps its group (＋ Add artboard lives there)", () => {
    const empty = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [tpl.name, other.name], "t0", "tpl-3");
    const v = { ...view(DEFAULT_ARTBOARD_FILTER), templates: [tpl, other, empty], templateSel: { active: null, anchor: null, checked: [tpl.id, other.id, empty.id] } };
    expect(visibleArtboards(v).map((a) => a.id)).toEqual(["a1", "a2", "b1"]);
    expect(artboardGroups(v).map((g) => g.template.id)).toEqual([tpl.id, other.id, empty.id]);
  });

  it("a filter narrows the visible order (gestures, header checkbox) and hides groups with no match", () => {
    const v = view(filter({ exported: "yes" }));
    expect(visibleArtboards(v).map((a) => a.id)).toEqual(["a1"]);
    expect(artboardGroups(v).map((g) => g.template.id)).toEqual([tpl.id]);
    expect(listedArtboardCount(v)).toBe(3); // "1 of 3"
  });

  it("File name reads the upload file name the row shows (the artboard's, else the shared name store)", () => {
    setUploadName("a2", "Cafe_icons_set");
    expect(visibleArtboards(view(filter({ fileName: "custom" }))).map((a) => a.id)).toEqual(["a2"]);
    expect(visibleArtboards(view(filter({ fileName: "work" }))).map((a) => a.id)).toEqual(["a1", "b1"]);
  });
});
