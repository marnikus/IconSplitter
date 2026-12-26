// upload_path_grammar.test.ts — two forms of SVG path data that drawing tools and minifiers write
// and the exporter misread (2026-12-26): arc flags written without a space ("0 01165 99"), and a
// drawing that goes on after `z` without a new `M`. The first lost most of the icon in the exported
// file; the second refused a good icon ("source paint extends outside its viewBox").
import { describe, expect, it } from "vitest";
import { prepareExportSvg } from "../src/lib/upload/prepare";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { outlineToPathData, pathOutline } from "../src/lib/upload/geom/outline";
import { pathGeometry, tokenizePath } from "../src/lib/upload/geom/path";
import { expandOutline, subpathsOf } from "../src/lib/upload/geom/expand/assemble";
import { outlineBounds } from "../src/lib/upload/geom/curvebounds";
import { fromPathData, toPathData } from "../src/lib/pathedit/model";

const NECK = "M274 81a30 30 0 0 1 0-60h108a30 30 0 0 1 0 60z";
const BODY = "v107c0 182-114 236-114 412v329a74 74 0 0 0 74 74h188a74 74 0 0 0 74-74V600c0-176-114-230-114-412V81";
const PEN = { width: 100, cap: "round", join: "round", miter: 4 } as const;
const svgOf = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" fill="none" stroke="#000" stroke-width="1px" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const shaded = { ...DEFAULT_UPLOAD_SETTINGS, shadowEnabled: true };
const boundsOf = (d: string) => outlineBounds(pathOutline(d)!).bounds!;

describe("arc flags are one digit each and may touch what follows them", () => {
  const wide = "M180 551a131 131 0 0 1 165 -152 131 131 0 0 1 182.4 -69.9A20 20 0 1 0 0.5 0.5";
  const tight = "M180 551a131 131 0 01165-152 131 131 0 01182.4-69.9A20 20 0 10.5.5";

  it("reads the tight form exactly like the spaced one", () => {
    expect(tokenizePath(tight)).toEqual(tokenizePath(wide));
    expect(outlineToPathData(pathOutline(tight)!)).toBe(outlineToPathData(pathOutline(wide)!));
    expect(outlineToPathData(pathOutline(tight)!)).not.toContain("NaN");
  });

  it("the drawing reaches the exported file whole", () => {
    const export_ = (d: string) => prepareExportSvg(svgOf(d), shaded);
    const spaced = export_("M300 300a100 100 0 0 1 200 0 100 100 0 0 1 -200 0M600 600h200");
    const result = export_("M300 300a100 100 0 01200 0 100 100 0 01-200 0M600 600h200");
    expect(result.ok && result.svg).toBe(spaced.ok && spaced.svg);
    expect(result.ok && !result.svg.includes("NaN")).toBe(true);
  });

  it("the path editor opens it without losing points", () => {
    expect(toPathData(fromPathData(tight))).toBe(toPathData(fromPathData(wide)));
    expect(toPathData(fromPathData(tight))).not.toContain("NaN");
  });
});

describe("a drawing that goes on after z starts a new open line at the closed one's start", () => {
  it("the outline model splits there", () => {
    const subs = subpathsOf(pathOutline(`${NECK}${BODY}`)!);
    expect(subs.map((s) => s.closed)).toEqual([true, false]);
    expect(subs[1].start).toEqual([274, 81]);
  });

  it("is drawn like the same path with the M written out", () => {
    const inked = (d: string) => outlineToPathData(expandOutline(pathOutline(d)!, PEN));
    expect(inked(`${NECK}${BODY}`)).toBe(inked(`${NECK}M274 81${BODY}`));
  });

  it("its ink stays within half the stroke of the line itself", () => {
    const line = boundsOf(`${NECK}${BODY}`);
    const ink = outlineBounds(expandOutline(pathOutline(`${NECK}${BODY}`)!, PEN)).bounds!;
    expect(ink.minY).toBeGreaterThanOrEqual(line.minY - 50.01);
    expect(ink.minX).toBeGreaterThanOrEqual(line.minX - 50.01);
  });

  it("the conservative bounds see two lines too, and z z adds nothing", () => {
    expect(pathGeometry(`${NECK}${BODY}`)!.subs.map((s) => s.closed)).toEqual([true, false]);
    expect(pathGeometry(`${NECK}z`)!.subs).toEqual(pathGeometry(NECK)!.subs);
    expect(subpathsOf(pathOutline(`${NECK}z`)!)).toHaveLength(1);
  });

  it("a bottle drawn this way gets its shadow (the reported icon)", () => {
    const result = prepareExportSvg(svgOf(`${NECK}${BODY}M274 157h108`), shaded);
    expect(result.ok ? "ok" : result.detail).toBe("ok");
  });
});

describe("a drawing that sticks out of its frame", () => {
  it("by a hair is exported with the hair", () => {
    const result = prepareExportSvg(svgOf("M300 300h400v732h-400z"), shaded);
    expect(result.ok ? "ok" : result.detail).toBe("ok");
  });
  it("by more is refused in words the user can act on", () => {
    const result = prepareExportSvg(svgOf("M300 300h1200"), shaded);
    expect(result.ok ? "ok" : result.detail).toMatch(/outside its frame \(right 47 %\).*choose another version/);
  });
});

describe("a drawing whose numbers are broken is never written to a file", () => {
  it.each([
    ["a number that is not one", "M10 10L50 50MNaN NaNL100 100"],
    ["an arc cut short", "M10 10a5 5 0 0 1"],
    ["a line cut short", "M10 10L50"],
  ])("%s is refused by name", (_label, d) => {
    const result = prepareExportSvg(svgOf(d), shaded);
    expect(result.ok ? "ok" : result.detail).toMatch(/broken numbers/);
  });
});
