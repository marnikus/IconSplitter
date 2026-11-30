// @vitest-environment happy-dom
// svg_builder_rescan_texts.test.ts — a rescan does not read every sheet's icons
// again (2026-12-01, scan speed). Before, each scan dropped every SVG text the
// stage and the listed sheets had loaded, and a new repository read and
// validated them all once more. Now a text is kept while its file's fingerprint
// (size:time, from the scan) is the same — in the model and in the repository —
// and only a changed or new icon is read.
import { beforeEach, describe, expect, it } from "vitest";
import type { BuilderIconAsset } from "../src/lib/svgBuilder/types";
import type { BuilderDiscovery } from "../src/svgBuilder/discovery";
import { builderReducer, type BuilderModel } from "../src/svgBuilder/model";
import { createAssetRepository } from "../src/svgBuilder/repository";
import { clearScanCaches } from "../src/svgBuilder/scancache";
import { countedLibrary, totalOps } from "./helpers/countfs";
import { discoverBuilderAssets } from "../src/svgBuilder/discovery";

const asset = (id: string, fingerprint: string) => ({ id, fingerprint, svgPath: `${id}.svg` }) as unknown as BuilderIconAsset;
const found = (assets: BuilderIconAsset[]) => ({ assets }) as unknown as BuilderDiscovery;

beforeEach(() => clearScanCaches());

describe("the model after a scan", () => {
  it("keeps the text of every icon whose file did not change; drops a changed and a gone one", () => {
    const before = { discovery: found([asset("a", "1:1"), asset("b", "1:1"), asset("c", "1:1")]), svgTexts: { a: "<A/>", b: "<B/>", c: "<C/>" } } as unknown as BuilderModel;
    const next = builderReducer(before, { type: "patch", patch: { discovery: found([asset("a", "1:1"), asset("b", "2:9")]), svgTexts: {} } });
    expect(next.svgTexts).toEqual({ a: "<A/>" });
  });

  it("another folder (a new root) starts with none", () => {
    const before = { root: { name: "x" }, discovery: found([asset("a", "1:1")]), svgTexts: { a: "<A/>" } } as unknown as BuilderModel;
    const next = builderReducer(before, { type: "patch", patch: { root: { name: "y" } as never, svgTexts: {} } });
    expect(next.svgTexts).toEqual({});
  });
});

describe("the repository after a rescan", () => {
  it("reads an unchanged icon's SVG from this session's cache — no file operation", async () => {
    const lib = countedLibrary(3);
    const first = await discoverBuilderAssets(lib.root);
    const repo1 = createAssetRepository(lib.root, first.assets);
    const code = await repo1.readSvg(first.assets[0].id);
    expect(code).toContain("<svg");
    const again = await discoverBuilderAssets(lib.root);
    const repo2 = createAssetRepository(lib.root, again.assets);
    lib.reset();
    expect(await repo2.readSvg(again.assets[0].id)).toBe(code);
    expect(totalOps(lib.ops)).toBe(0);
  });
});
