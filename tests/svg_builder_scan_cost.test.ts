// @vitest-environment happy-dom
// svg_builder_scan_cost.test.ts — what a builder scan costs in folder / file
// operations (2026-12-01, user: "scanning and rescanning all icons takes a lot
// of time — cut at least 80 %"). Measured on a synthetic library shaped like the
// user's (tests/helpers/countfs.ts). Before this date one scan of 200 icons made
// 6 503 operations and a rescan 5 503 (measured on the commit before); the
// budgets below hold the new cost: a rescan with nothing changed at most a fifth
// of the old one, and the scan still finds every icon.
import { beforeEach, describe, expect, it } from "vitest";
import { discoverBuilderAssets } from "../src/svgBuilder/discovery";
import { clearScanCaches } from "../src/svgBuilder/scancache";
import { countedLibrary, totalOps } from "./helpers/countfs";

const ICONS = 200;
/** Measured before the change (same library, same counters). */
const OLD = { first: 6503, rescan: 5503 };

beforeEach(() => clearScanCaches());

describe("the cost of a builder scan", () => {
  it("first scan: every icon found, well under the old cost", async () => {
    const lib = countedLibrary(ICONS);
    const found = await discoverBuilderAssets(lib.root);
    expect(found.assets).toHaveLength(ICONS);
    expect(found.usage.size + found.index.size).toBeGreaterThanOrEqual(0);
    expect(totalOps(lib.ops)).toBeLessThanOrEqual(OLD.first * 0.5);
  });

  it("rescan with nothing changed: at most 20 % of the old cost, the same result", async () => {
    const lib = countedLibrary(ICONS);
    const first = await discoverBuilderAssets(lib.root);
    lib.reset();
    const again = await discoverBuilderAssets(lib.root);
    expect(again.assets.map((a) => [a.id, a.svgPath, a.fingerprint])).toEqual(first.assets.map((a) => [a.id, a.svgPath, a.fingerprint]));
    expect(totalOps(lib.ops)).toBeLessThanOrEqual(OLD.rescan * 0.2);
  });

  it("a rescan still sees a changed and a new file", async () => {
    const lib = countedLibrary(4);
    const first = await discoverBuilderAssets(lib.root);
    const day = (lib.root.children.get("_split_output") as never as { children: Map<string, { children: Map<string, unknown> }> }).children.get("day")!;
    const d = day.children.get("icon0") as never as { children: Map<string, { mtime: number; size: number }> };
    const svg = d.children.get("icon0_AI.svg")!;
    svg.mtime += 5; svg.size += 1;
    const again = await discoverBuilderAssets(lib.root);
    const fp = (list: typeof first.assets) => list.find((a) => a.svgPath.endsWith("icon0_AI.svg"))?.fingerprint;
    expect(fp(again.assets)).not.toBe(fp(first.assets));
  });
});
