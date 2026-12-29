// getdata_rows.test.ts — what each tab hands to "Get data" (2026-11-10): for its
// selected rows only, in list order, the SVG file, the PNG file, the status
// (generation, review …) and the path, from its own row model.
import { describe, expect, it } from "vitest";
import { batchDataRows } from "../src/batch/getdatarows";
import { artboardDataRows, builderDataRows, type ArtboardDataFacts } from "../src/svgBuilder/getdatarows";
import type { FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { pairDataRows } from "../src/selectionv2/getdatarows";
import { sheetDataRows } from "../src/sheets/getdatarows";
import { stockDataRows } from "../src/stockupload/getdatarows";
import { svgDataRows } from "../src/svg/getdatarows";
import { uploadDataRows } from "../src/upload/getdatarows";

const as = <T,>(v: unknown) => v as T;

describe("Batch folders", () => {
  const rows = [
    { name: "fish_AI.png", relPath: "Sea/fish_AI.png", status: "processed", review: "approved", selected: true },
    { name: "owl_AI.png", relPath: "Sky/owl_AI.png", status: "unprocessed", review: "pending", selected: false },
    { name: "cat_AI.png", relPath: "cat_AI.png", status: "skipped", review: "warning", selected: true },
  ];
  it("takes the selected rows: the PNG, its path, its split status and review", () => {
    expect(batchDataRows(as(rows))).toEqual([
      { svg: null, png: { name: "fish_AI.png", path: "Sea/fish_AI.png" }, status: ["processed", "approved"] },
      { svg: null, png: { name: "cat_AI.png", path: "cat_AI.png" }, status: ["skipped", "warning"] },
    ]);
  });
});

describe("Selection V2", () => {
  const pair = (id: string, ai: string | null, decision: string) => ({
    pairId: id, base: "b", suffix: "", relDir: "Sea", decision,
    source: { relPath: `Sea/${id}.png` }, ai: ai === null ? null : { relPath: ai },
  });
  const pairs = [pair("fish", "Sea/fish_AI.png", "approved"), pair("owl", null, "pending"), pair("cat", "Sky/cat_AI.png", "declined")];
  it("takes the checked pairs: the AI image (else the original), its path, the decision", () => {
    expect(pairDataRows(as(pairs), ["cat", "owl"])).toEqual([
      { svg: null, png: { name: "owl.png", path: "Sea/owl.png" }, status: ["pending"] },
      { svg: null, png: { name: "cat_AI.png", path: "Sky/cat_AI.png" }, status: ["declined"] },
    ]);
  });
});

describe("Generate SVG", () => {
  const row = (id: string, status: string, review: string, svgPath: string | null) => ({
    source: { id, name: `${id}_AI.png`, relPath: `Sea/${id}_AI.png` },
    status, review, running: false, queued: false,
    meta: { preferred: null, versions: svgPath === null ? [] : [{ version: 2, svgPath, status: "generated", validation: { ok: true } }] },
  });
  const rows = [row("fish", "generated", "approved", "Sea/fish_AI_v2.svg"), row("owl", "not-generated", "pending", null), row("cat", "failed", "pending", null)];
  it("takes the checked rows: both files when generated, the generation status and the review", () => {
    expect(svgDataRows(as(rows), ["fish", "owl"])).toEqual([
      { svg: { name: "fish_AI_v2.svg", path: "Sea/fish_AI_v2.svg" }, png: { name: "fish_AI.png", path: "Sea/fish_AI.png" }, status: ["Generated", "Approved"] },
      { svg: null, png: { name: "owl_AI.png", path: "Sea/owl_AI.png" }, status: ["Not generated", "Pending"] },
    ]);
  });
  it("names a failure and a running row", () => {
    expect(svgDataRows(as(rows), ["cat"])[0].status).toEqual(["Failed", "Pending"]);
    expect(svgDataRows(as([{ ...rows[1], status: "generating" }]), ["owl"])[0].status[0]).toBe("Generating");
  });
});

describe("SVG to upload", () => {
  const row = (id: string, status: string, meta: string) => ({
    source: { id, svgName: `${id}.svg`, svgPath: `Sea/${id}.svg`, aiPath: `Sea/${id}_AI.png` }, status, meta: { state: meta },
  });
  it("takes the checked rows: the SVG, the AI PNG, the export status and the metadata state", () => {
    expect(uploadDataRows(as([row("fish", "processed", "accepted"), row("owl", "failed", "empty")]), ["owl"])).toEqual([
      { svg: { name: "owl.svg", path: "Sea/owl.svg" }, png: { name: "owl_AI.png", path: "Sea/owl_AI.png" }, status: ["failed", "metadata empty"] },
    ]);
  });
  it("no AI path, no PNG", () => {
    const r = row("x", "processed", "accepted");
    r.source.aiPath = "";
    expect(uploadDataRows(as([r]), ["x"])[0].png).toBeNull();
  });
});

describe("Upload (stock)", () => {
  const item = (id: string, files: unknown) => ({ id, stem: id, files });
  const files = (stem: string) => ({
    raster: { relPath: `export/${stem}.png`, fileName: `${stem}.png`, ext: "png" },
    svg: { relPath: `export/${stem}.svg`, fileName: `${stem}.svg`, ext: "svg" },
    eps: null, zip: null,
  });
  const names = new Map([["p-adobe", "Adobe Stock"], ["shutter", "Shutterstock"]]);
  const history = { fish: { "p-adobe": { status: "uploaded" }, shutter: { status: "failed" } } };
  it("takes the checked items: the exported SVG and PNG, and what each stock says", () => {
    const items = [item("fish", files("fish")), item("owl", files("owl"))];
    expect(stockDataRows(as(items), ["fish", "owl"], as(history), names)).toEqual([
      { svg: { name: "fish.svg", path: "export/fish.svg" }, png: { name: "fish.png", path: "export/fish.png" }, status: ["Adobe Stock: uploaded", "Shutterstock: failed"] },
      { svg: { name: "owl.svg", path: "export/owl.svg" }, png: { name: "owl.png", path: "export/owl.png" }, status: ["not uploaded"] },
    ]);
  });
  it("a JPEG export is not a PNG; a stock the app no longer lists keeps its id", () => {
    const jpg = item("a", { ...files("a"), raster: { relPath: "export/a.jpg", fileName: "a.jpg", ext: "jpg" } });
    expect(stockDataRows(as([jpg]), ["a"], as({ a: { gone: { status: "partial" } } }), names)[0]).toMatchObject({ png: null, status: ["gone: partial"] });
  });
});

describe("Single sheets", () => {
  const sheet = (id: string, boxes: number, excluded: number[]) => ({ id, name: `${id}.png`, boxes: Array.from({ length: boxes }, () => ({})), excluded });
  it("takes the checked sheets: the file name (no folder is known), how many icons are kept", () => {
    expect(sheetDataRows(as([sheet("a", 6, [1, 2]), sheet("b", 4, [])]), ["a"])).toEqual([
      { svg: null, png: { name: "a.png", path: "" }, status: ["4 of 6 icons"] },
    ]);
  });
});

describe("SVG builder", () => {
  const asset = (id: string) => ({ id, svgName: `${id}.svg`, svgPath: `Sea/${id}.svg` });
  it("takes the placed icons: the approved SVG file and its path", () => {
    expect(builderDataRows(as([asset("fish"), asset("owl")]), ["owl"])).toEqual([
      { svg: { name: "owl.svg", path: "Sea/owl.svg" }, png: null, status: ["Approved"] },
    ]);
  });
});

// 2026-12-29 (user): "add get data btn feature - same as using in other tabs already" — the Final artboards bar.
describe("SVG builder: Final artboards", () => {
  const board = (id: string, over: Partial<FinalArtboard> = {}) => ({ id, placedIds: ["a", "b"], metadata: null, exportedAt: null, folder: null, ...over }) as unknown as FinalArtboard;
  const boards = [
    board("one", { exportedAt: "2026-12-02T00:00:00.000Z", folder: "_artboard_sheets/Plain/artboard_01_breakfast", metadata: { state: "accepted" } as FinalArtboard["metadata"] }),
    board("two", { metadata: { state: "invalid" } as FinalArtboard["metadata"] }),
    board("three", { exportedAt: "2026-12-03T00:00:00.000Z", folder: "_artboard_sheets/Plain/artboard_03_tea" }),
  ];
  const facts = (over: Partial<ArtboardDataFacts> = {}) => (a: FinalArtboard): ArtboardDataFacts =>
    ({ stem: `${a.id}_upload`, cells: 2, folder: a.folder, formats: { svg: true, png: true }, ...over });

  it("takes the checked artboards in list order: the files its upload name carries, their path once exported, metadata · exported · problem", () => {
    expect(artboardDataRows(boards, ["three", "one", "two"], facts())).toEqual([
      { svg: { name: "three_upload.svg", path: "_artboard_sheets/Plain/artboard_03_tea/export/three_upload.svg" },
        png: { name: "three_upload.png", path: "_artboard_sheets/Plain/artboard_03_tea/export/three_upload.png" }, status: ["No metadata", "Exported"] },
      { svg: { name: "one_upload.svg", path: "_artboard_sheets/Plain/artboard_01_breakfast/export/one_upload.svg" },
        png: { name: "one_upload.png", path: "_artboard_sheets/Plain/artboard_01_breakfast/export/one_upload.png" }, status: ["Metadata accepted", "Exported"] },
      { svg: { name: "two_upload.svg", path: "" }, png: { name: "two_upload.png", path: "" }, status: ["Metadata invalid", "Not exported", "Texts did not pass"] },
    ]);
  });

  it("on Database there is no folder: names, no path; a format switched off gives no file of it; an id not in the list is skipped", () => {
    expect(artboardDataRows(boards, ["one", "gone"], facts({ folder: null, formats: { svg: true, png: false } }))).toEqual([
      { svg: { name: "one_upload.svg", path: "" }, png: null, status: ["Metadata accepted", "Exported"] },
    ]);
  });

  it("an empty cell of a deleted icon is said", () => {
    const lost = board("hole", { lost: { b: { label: "bread", at: "t" } } } as Partial<FinalArtboard>);
    expect(artboardDataRows([lost], ["hole"], facts()).map((r) => r.status)).toEqual([["No metadata", "Not exported", "Empty cell of a deleted icon"]]);
  });
});
