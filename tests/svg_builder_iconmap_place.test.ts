// svg_builder_iconmap_place.test.ts — icon-map.json lives ONLY inside a
// `_split_output` folder (2026-11-30, user: "icon map should be only inside the
// _split_output folder — do not create it anywhere else as the user changes
// folders"). Opened `_split_output` itself: the map is written in it. Opened its
// parent: the map is written INSIDE `_split_output`, with paths relative to it
// and only the icons under it. Any other folder: no map is written at all.
import { describe, expect, it } from "vitest";
import type { BuilderIconAsset } from "../src/lib/svgBuilder/types";
import { refreshIconMap } from "../src/svgBuilder/iconmapstore";
import { combineRoots } from "../src/lib/combinedroot";
import { FakeDir, FakeFile } from "./helpers/fakefs";

const asset = (svgPath: string, name: string) => ({ id: name, name, label: name, base: name, suffix: "", category: "c", tags: [], svgPath,
  metaPath: `${svgPath}.json`, svgName: name, version: 1, fingerprint: name, approved: true }) as unknown as BuilderIconAsset;
const read = (dir: FakeDir) => JSON.parse((dir.children.get("icon-map.json") as FakeFile).text) as { count: number; icons: Array<{ folder: string; files: { svg: string } }> };

describe("where icon-map.json is written", () => {
  it("the opened folder IS _split_output: in it", async () => {
    const root = new FakeDir("_split_output");
    const state = await refreshIconMap(root, [asset("2026-11/a/a.svg", "a")]);
    expect(read(root).icons[0].files.svg).toBe("2026-11/a/a.svg");
    expect(state.count).toBe(1);
  });

  it("the opened folder HOLDS _split_output: inside it, paths relative to it, only its icons — nothing beside it", async () => {
    const root = new FakeDir("Picked");
    const out = await root.getDirectoryHandle("_split_output", { create: true });
    const state = await refreshIconMap(root, [asset("_split_output/2026-11/a/a.svg", "a"), asset("elsewhere/b.svg", "b")]);
    expect(root.children.has("icon-map.json")).toBe(false);
    expect(read(out).count).toBe(1);
    expect(read(out).icons[0]).toMatchObject({ folder: "2026-11/a", files: { svg: "2026-11/a/a.svg", svgJson: "2026-11/a/a.svg.json" } });
    expect(state.error).toBeNull();
  });

  it("any other folder: no map at all, and the bar says why", async () => {
    const root = new FakeDir("_artboard_sheets");
    const state = await refreshIconMap(root, [asset("x/a.svg", "a")]);
    expect(root.children.size).toBe(0);
    expect(state.count).toBe(0);
    expect(state.path).toMatch(/_split_output/);
  });

  it("combined folders: each member by the same rule", async () => {
    const a = new FakeDir("_split_output"), b = new FakeDir("Other");
    (await a.getDirectoryHandle("d", { create: true })).children.set("a.svg", new FakeFile("a.svg"));
    (await b.getDirectoryHandle("e", { create: true })).children.set("b.svg", new FakeFile("b.svg"));
    await refreshIconMap(await combineRoots(a, b), [asset("d/a.svg", "a"), asset("e/b.svg", "b")]);
    expect(read(a).count).toBe(1);
    expect(b.children.has("icon-map.json")).toBe(false);
  });
});
