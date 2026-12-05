// svg_download_plan.test.ts — Generate SVG "Download" (2026-12-05, user): the
// checked rows' SHOWN SVG version and chosen AI source image, by type, into one
// folder. The plan names every file; a name taken in the batch or already in
// the folder gets the next free " (2)" name, so nothing is ever overwritten.
import { describe, expect, it } from "vitest";
import { freeName, planDownload, type DownloadItem } from "../src/lib/svgdownload";

const items: DownloadItem[] = [
  { id: "fog", svg: "architecture/fog_AI_v3.svg", ai: "architecture/fog_AI_2.png" },
  { id: "court", svg: null, ai: "architecture/court_AI.png" },
  { id: "fog2", svg: "split_02/architecture/fog_AI_v3.svg", ai: "split_02/architecture/fog_AI_2.png" },
];

describe("planDownload", () => {
  it("SVG only: the shown version of every row that has one; rows without one are counted", () => {
    const plan = planDownload(items, ["svg"], []);
    expect(plan.files.map((f) => [f.id, f.kind, f.from, f.name])).toEqual([
      ["fog", "svg", "architecture/fog_AI_v3.svg", "fog_AI_v3.svg"],
      ["fog2", "svg", "split_02/architecture/fog_AI_v3.svg", "fog_AI_v3 (2).svg"],
    ]);
    expect(plan.noSvg).toBe(1);
    expect(plan.rows).toBe(3);
  });

  it("both types: each row's SVG then its AI image, in row order", () => {
    const plan = planDownload(items.slice(0, 2), ["svg", "ai"], []);
    expect(plan.files.map((f) => f.name)).toEqual(["fog_AI_v3.svg", "fog_AI_2.png", "court_AI.png"]);
  });

  it("AI only: no row is short of an SVG", () => {
    const plan = planDownload(items, ["ai"], []);
    expect(plan.files.map((f) => f.kind)).toEqual(["ai", "ai", "ai"]);
    expect(plan.noSvg).toBe(0);
  });

  it("names already in the folder are never reused (case-blind, as on Windows)", () => {
    const plan = planDownload(items.slice(0, 1), ["svg", "ai"], ["FOG_AI_V3.svg", "fog_AI_2.png", "fog_AI_2 (2).png"]);
    expect(plan.files.map((f) => f.name)).toEqual(["fog_AI_v3 (2).svg", "fog_AI_2 (3).png"]);
  });

  it("no type ticked: nothing to save", () => {
    expect(planDownload(items, [], []).files).toEqual([]);
  });
});

describe("freeName", () => {
  it("keeps a free name, numbers a taken one, also without an extension", () => {
    expect(freeName("a.svg", new Set())).toBe("a.svg");
    expect(freeName("a.svg", new Set(["a.svg"]))).toBe("a (2).svg");
    expect(freeName("README", new Set(["readme"]))).toBe("README (2)");
  });
});
