// folder_membership.test.ts — which added folder each listed item comes from
// (2026-12-03, user: "as the user can add more folders, he should also filter
// the list by these directories"). A combined root merges same-named folders,
// so a path alone does not say its folder: membership is probed per DIRECTORY
// (a folder only one member has settles every file in it) and per file only
// where two members share the folder — the first member wins, as in
// combinedroot. The cost stays per directory, not per item.
import { describe, expect, it } from "vitest";
import { combineRoots } from "../src/lib/combinedroot";
import { folderLabels, folderMembership, inFolders } from "../src/lib/foldermembers";
import { FakeDir, FakeFile } from "./helpers/fakefs";

class Counted extends FakeDir {
  static calls = 0;
  override async getDirectoryHandle(n: string, o?: { create?: boolean }): Promise<FakeDir> { Counted.calls += 1; return super.getDirectoryHandle(n, o); }
  override async getFileHandle(n: string, o?: { create?: boolean }): Promise<FakeFile> { Counted.calls += 1; return super.getFileHandle(n, o); }
}

function tree(name: string, files: string[]): FakeDir {
  const root = new Counted(name);
  for (const path of files) {
    const parts = path.split("/");
    const file = parts.pop()!;
    let d: FakeDir = root;
    for (const p of parts) {
      let next = d.children.get(p) as FakeDir | undefined;
      if (!next) { next = new Counted(p); d.children.set(p, next); }
      d = next;
    }
    d.children.set(file, new FakeFile(file, 1, 1, "x"));
  }
  return root;
}

describe("folder membership", () => {
  it("a plain folder has no membership to tell", async () => {
    expect((await folderMembership(tree("a", ["x/1.png"]), ["x/1.png"])).size).toBe(0);
  });

  it("own folders, a shared folder and a file both have (the first member wins)", async () => {
    const a = tree("food", ["fruit/apple.png", "shared/pear.png", "shared/both.png"]);
    const b = tree("tools", ["hammer/h.png", "shared/saw.png", "shared/both.png"]);
    const root = await combineRoots(a, b);
    const m = await folderMembership(root, ["fruit/apple.png", "hammer/h.png", "shared/pear.png", "shared/saw.png", "shared/both.png", "gone/x.png"]);
    expect(Object.fromEntries(m)).toEqual({ "fruit/apple.png": 0, "hammer/h.png": 1, "shared/pear.png": 0, "shared/saw.png": 1, "shared/both.png": 0 });
  });

  it("costs about directories × folders, not items × depth", async () => {
    const files = Array.from({ length: 200 }, (_, i) => `deep/one/two/d${i % 4}/f${i}.png`);
    const root = await combineRoots(tree("a", files.filter((_, i) => i % 2 === 0)), tree("b", ["other/x.png"]));
    Counted.calls = 0;
    const m = await folderMembership(root, files.filter((_, i) => i % 2 === 0));
    expect(m.size).toBe(100);
    expect(Counted.calls).toBeLessThan(30);
  });
});

describe("folder labels and the filter", () => {
  it("labels are the folder names; the same name twice is numbered", async () => {
    const root = await combineRoots(await combineRoots(tree("Picked", ["a/1.png"]), tree("Picked", ["b/1.png"])), tree("Other", ["c/1.png"]));
    expect(folderLabels(root)).toEqual([["folder:0", "Picked"], ["folder:1", "Picked (2)"], ["folder:2", "Other"]]);
    expect(folderLabels(tree("solo", []))).toEqual([]);
  });

  it("keeps the picked folders' items; an item whose folder is not known yet stays shown", () => {
    const of = new Map([["a", 0], ["b", 1]]);
    expect(inFolders("a", ["folder:0"], of)).toBe(true);
    expect(inFolders("b", ["folder:0"], of)).toBe(false);
    expect(inFolders("c", ["folder:0"], of)).toBe(true);
    expect(inFolders("b", "all", of)).toBe(true);
    expect(inFolders("b", ["folder:9"], of)).toBe(true); // a remembered folder no longer listed filters nothing
  });
});
