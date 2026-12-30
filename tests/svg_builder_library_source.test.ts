// @vitest-environment happy-dom
// svg_builder_library_source.test.ts — the SVG builder's library FROM the
// database (2026-12-18, stage 2 of docs/current/sor/library-db.md; user: "in
// sheets' icons it starts using only information from the DB about these icons,
// not from the folder any more"). Pure pieces:
//  - a database row becomes the builder's icon exactly as it was imported, and
//    its usage becomes the usage record the builder counts with;
//  - icon SVG code is fetched from the database in ONE request per burst, read
//    once, and a bad SVG is an unreadable icon, never a crash;
//  - which templates / artboards changed since they were last sent.
import { builderAuditLine } from "../src/svgBuilder/discovery";
import { describe, expect, it, vi } from "vitest";
import type { LibraryIconSummary } from "../src/lib/library/client";
import { assetOfLibrary, createLibraryRepository, discoveryFromLibrary, discoveryWith, listDiff, usageOfLibrary } from "../src/svgBuilder/librarysource";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const row = (id: string, over: Partial<LibraryIconSummary> = {}): LibraryIconSummary => ({
  id, name: `${id}_AI`, label: id, style: "base", category: "ui", fingerprint: "10:100", version: 1, title: "", description: "", tags: ["x"],
  sourceRoot: "lib", sourcePath: `ui/${id}_AI.svg`, approvedAt: "t", updatedAt: "t", svgBytes: SVG.length, exported: false, usedIn: [], usage: [],
  asset: { id, base: id, suffix: "", label: `Label ${id}`, category: "food", tags: ["fruit"], svgPath: `food/${id}_AI.svg`, svgName: `${id}_AI.svg`, version: 3, fingerprint: "24:3400", metaPath: `food/${id}_AI.svg.json`, approved: true, title: "Apple icon" },
  ...over,
});

describe("a database row as the builder's icon", () => {
  it("is the asset that was imported; its category is its group, not the folder it was made in", () => {
    expect(assetOfLibrary(row("apple", { groupId: 2, group: "Fruit" })).category).toBe("Fruit");
    expect(assetOfLibrary(row("apple"))).toMatchObject({ id: "apple", label: "Label apple", category: "Ungrouped", svgPath: "food/apple_AI.svg", version: 3, title: "Apple icon", approved: true });
  });
  it("is rebuilt from the row's own columns when no asset document was kept (a stage-1 row) or it names another icon", () => {
    for (const asset of [null, { id: "other", label: "x", svgPath: "y" }, "nonsense"]) {
      expect(assetOfLibrary(row("apple", { asset, title: "Apple", description: "Red." }))).toMatchObject({
        id: "apple", label: "apple", category: "Ungrouped", svgPath: "ui/apple_AI.svg", svgName: "apple_AI.svg", version: 1, fingerprint: "10:100", approved: true, title: "Apple", description: "Red.", keywords: ["x"] });
    }
  });
  it("is not found by the names of the folders it was made in; its own words stay", () => {
    const asset = { ...(row("x").asset as object), id: "x", base: "red-apple", label: "Red apple", category: "asset 6", svgPath: "2026-11/asset 6/apple/red-apple_0B.svg", tags: ["approved", "asset", "2026", "11", "apple", "red", "fruit"], keywords: ["fruit"] };
    expect(assetOfLibrary(row("x", { asset })).tags).toEqual(["approved", "apple", "red", "fruit"]);
    const { category: _none, ...old } = asset;
    expect(assetOfLibrary(row("x", { asset: old })).tags).toEqual(["approved", "apple", "red", "fruit"]);
  });
  it("its usage is the builder's usage record: how often, when last, newest first", () => {
    expect(usageOfLibrary(row("apple"))).toBeNull();
    expect(usageOfLibrary(row("apple", { usage: [{ artboardId: "art-1", at: "2026-12-01T00:00:00.000Z" }, { artboardId: "art-2", at: "2026-12-05T00:00:00.000Z" }] }))).toEqual({
      v: 1, id: "apple", svgPath: "food/apple_AI.svg", used: 2, last: "2026-12-05T00:00:00.000Z",
      history: [{ at: "2026-12-05T00:00:00.000Z", artboard: "art-2" }, { at: "2026-12-01T00:00:00.000Z", artboard: "art-1" }] });
  });
  it("a whole library becomes one discovery the builder can use as a scan", () => {
    const found = discoveryFromLibrary([row("apple", { usage: [{ artboardId: "art-1", at: "t1" }], exported: true }), row("bread")], { apple: { junk: true } });
    expect(found.assets.map((a) => a.id)).toEqual(["apple", "bread"]);
    expect([...found.usage.keys()]).toEqual(["apple"]);
    expect(found.index.size).toBe(0); // an index document that does not parse is no index
    expect(found).toMatchObject({ rows: [], excluded: [], corruptFiles: [], unreadable: [], withMetadata: 1 });
    expect(found.audit.svgFiles).toBe(2);
    expect(builderAuditLine(found, true)).toBe("2 approved icon(s) from the database · 1 with a title and tags");
  });
});

describe("icon SVG code from the database", () => {
  const assets = [assetOfLibrary(row("apple")), assetOfLibrary(row("bread")), assetOfLibrary(row("cake"))];
  it("one request for a burst of reads, and each icon is fetched once", async () => {
    const fetchSvgs = vi.fn(async (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, SVG])));
    const repo = createLibraryRepository(assets, fetchSvgs);
    const got = await Promise.all([repo.readSvg("apple"), repo.readSvg("bread"), repo.readSvg("apple")]);
    expect(got).toEqual([SVG, SVG, SVG]);
    expect(fetchSvgs).toHaveBeenCalledTimes(1);
    expect(fetchSvgs.mock.calls[0][0]).toEqual(["apple", "bread"]);
    await repo.readSvg("bread");
    expect(fetchSvgs).toHaveBeenCalledTimes(1); // kept
    expect((await repo.render("apple")).ok).toBe(true);
    expect(repo.byId("cake")?.id).toBe("cake");
    expect(repo.fingerprintOf("cake")).toBe("24:3400");
  });
  it("an icon the database does not have, a bad SVG and a failed request are unreadable icons", async () => {
    const repo = createLibraryRepository(assets, async (ids) => Object.fromEntries(ids.filter((id) => id !== "bread").map((id) => [id, id === "cake" ? "<script>alert(1)</script>" : SVG])));
    expect(await repo.readSvg("bread")).toBeNull();
    expect(await repo.readSvg("cake")).toBeNull();
    expect(await repo.readSvg("unknown")).toBeNull();
    expect((await repo.render("bread")).ok).toBe(false);
    const down = createLibraryRepository(assets, async () => { throw new Error("helper down"); });
    expect(await down.readSvg("apple")).toBeNull();
  });
});

// 2026-12-26, user: "if in sheet artboard is an icon I change to new version, does it change automatically in this sheet artboard?"
describe("some icons are other ones in the database now", () => {
  const at = (id: string, over: object = {}, path = `ui/${id}_AI.svg`) => { const r = row(id); return { ...r, sourcePath: path, asset: { ...(r.asset as object), svgPath: path, ...over } }; };
  it("only they are exchanged; a new one goes to its place; everything else is the same object", () => {
    const before = discoveryFromLibrary([at("apple", { version: 1 }), at("bread"), { ...at("date"), usage: [{ artboardId: "art-1", at: "t1" }] }], {});
    const now = discoveryWith(before, [{ ...at("apple", { version: 2, fingerprint: "9:9" }), usage: [{ artboardId: "art-2", at: "t2" }] }, at("cake")], {});
    expect(now.assets.map((a) => [a.id, a.version])).toEqual([["apple", 2], ["bread", 3], ["cake", 3], ["date", 3]]);
    expect(now.assets[1]).toBe(before.assets[1]);
    expect([...now.usage.keys()].sort()).toEqual(["apple", "date"]);
    expect(now.audit.svgFiles).toBe(4);
  });
  it("their drawings are read again, no other one", async () => {
    let drawn = 1;
    const fetchSvgs = vi.fn(async (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, SVG.replace("M3 3", `M${drawn} 3`)])));
    const assets = [assetOfLibrary(row("apple")), assetOfLibrary(row("bread"))], first = createLibraryRepository(assets, fetchSvgs);
    await Promise.all([first.render("apple"), first.render("bread")]);
    drawn = 2;
    const next = first.renewed(assets, new Set(["apple"]));
    expect(await next.readSvg("apple")).toContain("M2 3");
    expect(await next.readSvg("bread")).toContain("M1 3");
    expect((await next.render("apple")).html).toContain("M2 3");
    expect((await next.render("bread")).html).toContain("M1 3");
    expect(fetchSvgs.mock.calls.map((c) => c[0])).toEqual([["apple", "bread"], ["apple"]]);
  });
});

describe("what to send after a change", () => {
  it("names the new and changed items and the removed ids; nothing when nothing changed", () => {
    const a = { id: "a", n: 1 }, b = { id: "b", n: 1 }, c = { id: "c", n: 1 };
    const sent = new Map([["a", a], ["b", b]]);
    expect(listDiff(sent, [a, b])).toEqual({ changed: [], removed: [] });
    const b2 = { id: "b", n: 2 };
    expect(listDiff(sent, [a, b2, c])).toEqual({ changed: [b2, c], removed: [] });
    expect(listDiff(sent, [b])).toEqual({ changed: [], removed: ["a"] });
    expect(listDiff(new Map(), [a])).toEqual({ changed: [a], removed: [] });
  });
});
