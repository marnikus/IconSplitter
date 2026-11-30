// combined_root_iconmaps.test.ts — several folders, several icon-map.json files
// (2026-12-01, user: "does it work with multi folders with multi icon-map.json
// files — no collisions, merged or used separately?"). Two libraries that each
// hold a `_split_output` are combined: each keeps its OWN map inside its own
// `_split_output`, listing only its own icons with paths relative to it, so the
// map is the same whether the folder is combined or opened alone. An unchecked
// folder's map is not touched. A path both folders have belongs to the first.
import { describe, expect, it } from "vitest";
import { combineRoots, withFolderChecked } from "../src/lib/combinedroot";
import type { BuilderIconAsset } from "../src/lib/svgBuilder/types";
import { refreshIconMap } from "../src/svgBuilder/iconmapstore";
import { FakeDir, FakeFile } from "./helpers/fakefs";

const asset = (svgPath: string, name: string) => ({ id: name, name, label: name, base: name, suffix: "", category: "c", tags: [], svgPath,
  metaPath: `${svgPath}.json`, svgName: name, version: 1, fingerprint: name, approved: true }) as unknown as BuilderIconAsset;

/** A library folder holding `_split_output/<day>/<icon>.svg` for each icon. */
function library(name: string, day: string, icons: string[]): { root: FakeDir; out: FakeDir } {
  const root = new FakeDir(name), out = new FakeDir("_split_output"), d = new FakeDir(day);
  root.children.set("_split_output", out);
  out.children.set(day, d);
  for (const i of icons) d.children.set(`${i}.svg`, new FakeFile(`${i}.svg`));
  return { root, out };
}
const mapOf = (out: FakeDir) => JSON.parse((out.children.get("icon-map.json") as FakeFile).text) as { count: number; icons: Array<{ name: string; files: { svg: string } }> };
const names = (out: FakeDir) => mapOf(out).icons.map((i) => i.name).sort();

describe("two libraries combined", () => {
  it("each gets its own map with only its own icons, paths relative to its _split_output", async () => {
    const a = library("Picked", "2026-11", ["apple", "pear"]), b = library("test_process_6", "2026-12", ["gear"]);
    const root = await combineRoots(a.root, b.root);
    const assets = [asset("_split_output/2026-11/apple.svg", "apple"), asset("_split_output/2026-11/pear.svg", "pear"), asset("_split_output/2026-12/gear.svg", "gear")];
    const state = await refreshIconMap(root, assets);
    expect(names(a.out)).toEqual(["apple", "pear"]);
    expect(names(b.out)).toEqual(["gear"]);
    expect(mapOf(b.out).icons[0].files.svg).toBe("2026-12/gear.svg");
    expect(state.count).toBe(3);
    expect(a.root.children.has("icon-map.json") || b.root.children.has("icon-map.json")).toBe(false);
  });

  it("the map a folder gets combined is the map it gets alone", async () => {
    const a = library("Picked", "2026-11", ["apple"]), b = library("Other", "2026-12", ["gear"]);
    await refreshIconMap(await combineRoots(a.root, b.root), [asset("_split_output/2026-11/apple.svg", "apple"), asset("_split_output/2026-12/gear.svg", "gear")]);
    const combined = (b.out.children.get("icon-map.json") as FakeFile).text;
    await refreshIconMap(b.root, [asset("_split_output/2026-12/gear.svg", "gear")]);
    expect((b.out.children.get("icon-map.json") as FakeFile).text).toBe(combined);
  });

  it("an unchecked folder's map is left as it is", async () => {
    const a = library("Picked", "2026-11", ["apple"]), b = library("Other", "2026-12", ["gear"]);
    b.out.children.set("icon-map.json", new FakeFile("icon-map.json", 3, 1, "old"));
    const onlyA = withFolderChecked(await combineRoots(a.root, b.root), 1, false);
    await refreshIconMap(onlyA, [asset("_split_output/2026-11/apple.svg", "apple")]);
    expect((b.out.children.get("icon-map.json") as FakeFile).text).toBe("old");
    expect(names(a.out)).toEqual(["apple"]);
  });

  it("the same path in both folders belongs to the first: the second folder's map does not list it", async () => {
    const a = library("Picked", "2026-11", ["apple"]), b = library("Copy", "2026-11", ["apple", "gear"]);
    await refreshIconMap(await combineRoots(a.root, b.root), [asset("_split_output/2026-11/apple.svg", "apple"), asset("_split_output/2026-11/gear.svg", "gear")]);
    expect(names(a.out)).toEqual(["apple"]);
    expect(names(b.out)).toEqual(["gear"]); // its own apple.svg is hidden behind the first folder's
  });
});
