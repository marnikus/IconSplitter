// @vitest-environment node
// disk_save.test.ts — which files the page gives the helper to replace, and which stay the browser's (2026-12-26,
// lib/disksave.ts; docs/current/sor/folder-saving.md). Of several folders opened as one, a file is where the first of them
// has it — as the browser's way finds it (lib/combinedroot).
import { describe, expect, it } from "vitest";
import { combineRoots } from "../src/lib/combinedroot";
import type { DiskSaved, FolderClient } from "../src/lib/diskclient";
import { replaceFiles } from "../src/lib/disksave";
import type { DirHandleLike } from "../src/lib/fs";

/** A folder the user picked, as the browser hands it over; its files are the helper's business here. */
const picked = (name: string): DirHandleLike => ({
  kind: "directory", name, queryPermission: async () => "granted", getFileHandle: async () => ({}) as never, getDirectoryHandle: async () => { throw new Error("no"); },
  removeEntry: async () => undefined, async *entries() { /* not asked */ },
}) as unknown as DirHandleLike;

/** The helper: which folder has which files (a file's folder "d" is there when one of its files is, or "d/" is named); `away` = it does not answer, `restarts` = it forgets its keys before the n-th save. */
function helper(has: Record<string, string[]>) {
  const seen = { opened: [] as string[], saves: [] as Array<[string, string[]]>, away: false, restartAt: -1, locked: [] as string[], made: [] as string[] };
  let keys = new Set<string>();
  const client = {
    ready: async () => !seen.away,
    open: async (path: string) => { if (seen.away || has[path] === undefined) return null; seen.opened.push(path); keys.add(path); return path; },
    list: async () => null, read: async () => null,
    replace: async (key: string, files: readonly { path: string }[], make = false): Promise<DiskSaved[] | null> => {
      if (seen.saves.length === seen.restartAt) { keys = new Set(); seen.restartAt = -1; }
      if (seen.away || !keys.has(key)) return null;
      seen.saves.push([key, files.map((f) => f.path)]);
      const dirs = new Set(has[key].map(dirOf));
      return files.map((f) => {
        if (seen.locked.includes(f.path)) return "no";
        if (has[key].includes(f.path)) return "saved";
        if (!dirs.has(dirOf(f.path))) return "nowhere";
        if (make) seen.made.push(`${key}:${f.path}`);
        return make ? "saved" : "none";
      });
    },
  } satisfies FolderClient;
  return { io: { client, pathOf: (d: DirHandleLike) => d.name }, seen };
}
const dirOf = (p: string) => p.slice(0, p.lastIndexOf("/") + 1);
const files = (...paths: string[]) => paths.map((path) => ({ path, text: "{}" }));
const left = async (got: Promise<readonly { path: string }[]>) => (await got).map((f) => f.path);

describe("files replaced through the helper", () => {
  it("many files are few requests, and none is left for the browser", async () => {
    const all = Array.from({ length: 1000 }, (_, i) => `d/${i}.svg.json`), { io, seen } = helper({ A: all });
    expect(await left(replaceFiles(picked("A"), files(...all), io, true))).toEqual([]);
    expect(seen.saves.length).toBeLessThanOrEqual(5);
    expect(seen.opened).toEqual(["A"]);
  });

  it("large files go in more requests: the helper takes 8 MB at once", async () => {
    const { io, seen } = helper({ A: ["1", "2", "3"] });
    await replaceFiles(picked("A"), ["1", "2", "3"].map((path) => ({ path, text: "x".repeat(1_500_000) })), io, true);
    expect(seen.saves.map((s) => s[1])).toEqual([["1"], ["2"], ["3"]]);
  });

  it("of two folders opened as one, the first that has the file; a new one whose folder both have is the browser's", async () => {
    const root = await combineRoots(picked("A"), picked("B")), { io, seen } = helper({ A: ["both", "a"], B: ["both", "b"] });
    expect(await left(replaceFiles(root, files("a", "b", "both", "new"), io, true))).toEqual(["new"]);
    expect(seen.saves).toEqual([["A", ["a", "b", "both", "new"]], ["B", ["b", "new"]]]);
    expect(seen.made).toEqual([]);
  });

  it("a new file is made where its folder is, when only one of them has that folder", async () => {
    const root = await combineRoots(picked("A"), picked("B")), { io, seen } = helper({ A: ["x/1", "s/1"], B: ["y/1", "s/1"] });
    expect(await left(replaceFiles(root, files("y/new", "x/new", "s/new", "z/new"), io, true))).toEqual(["s/new", "z/new"]);
    expect(seen.made.sort()).toEqual(["A:x/new", "B:y/new"]);
  });

  it("in one folder a new file is made at once, without asking twice", async () => {
    const { io, seen } = helper({ A: ["x/1"] });
    expect(await left(replaceFiles(picked("A"), files("x/new", "x/1", "gone/new"), io, true))).toEqual(["gone/new"]);
    expect(seen.saves).toHaveLength(1);
    expect(seen.made).toEqual(["A:x/new"]);
  });

  it("a file the first folder has but cannot replace now is the browser's, not the second folder's", async () => {
    const root = await combineRoots(picked("A"), picked("B")), { io, seen } = helper({ A: ["both"], B: ["both"] });
    seen.locked = ["both"];
    expect(await left(replaceFiles(root, files("both"), io, true))).toEqual(["both"]);
    expect(seen.saves).toEqual([["A", ["both"]]]);
  });

  it("a folder the helper cannot open ends it: the file could be there", async () => {
    const root = await combineRoots(picked("unknown"), picked("B")), { io, seen } = helper({ B: ["both"] });
    expect(await left(replaceFiles(root, files("both"), io, true))).toEqual(["both"]);
    expect(seen.saves).toEqual([]);
  });

  it("a helper started anew in the middle is shown the folder again", async () => {
    const all = Array.from({ length: 500 }, (_, i) => `d/${i}.svg.json`), { io, seen } = helper({ A: all });
    seen.restartAt = 1;
    expect(await left(replaceFiles(picked("A"), files(...all), io, true))).toEqual([]);
    expect(seen.opened).toEqual(["A", "A"]);
  });

  it("a single file is not worth showing the folder to the helper; once it knows it, it gets that one too", async () => {
    const root = picked("A"), { io, seen } = helper({ A: ["1"] });
    expect(await left(replaceFiles(root, files("1"), io, false))).toEqual(["1"]);
    expect(seen.opened).toEqual([]);
    await replaceFiles(root, files("1"), io, true);
    expect(await left(replaceFiles(root, files("1"), io, false))).toEqual([]);
  });

  it("no helper: everything is the browser's", async () => {
    const { io, seen } = helper({ A: ["1", "2"] });
    seen.away = true;
    expect(await left(replaceFiles(picked("A"), files("1", "2"), io, true))).toEqual(["1", "2"]);
  });
});
