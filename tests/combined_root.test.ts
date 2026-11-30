// combined_root.test.ts — several folders opened as ONE root (2026-11-30, user:
// "add several different folders as root, combine them, search results in one
// group — for any tab"). A combined root is a merged view: every member's
// content under the same relative paths (so paths recorded in pair files keep
// working), folders of the same name merged, the first member winning a file
// both have. New files go into the member that holds their folder (the first
// when none does). It is kept across reloads as its member folders.
import { describe, expect, it } from "vitest";
import { combineRoots, isCombinedRoot, memberHolding, membersOf, packRoot, unpackRoot } from "../src/lib/combinedroot";
import { readDirTree, readTextAt, writeFileOverwrite } from "../src/lib/fs";
import { FakeDir, FakeFile } from "./helpers/fakefs";

function dir(name: string, tree: Record<string, unknown>): FakeDir {
  const d = new FakeDir(name);
  for (const [k, v] of Object.entries(tree)) d.children.set(k, typeof v === "string" ? new FakeFile(k, v.length, 1, v) : dir(k, v as Record<string, unknown>));
  return d;
}
const names = async (d: { entries(): AsyncIterable<[string, unknown]> }) => { const out: string[] = []; for await (const [n] of d.entries()) out.push(n); return out.sort(); };

const A = () => dir("Picked", { "a.svg": "A", shared: { "one.svg": "1", "both.txt": "from A" }, onlyA: { "x.svg": "x" } });
const B = () => dir("Other", { "b.svg": "B", shared: { "two.svg": "2", "both.txt": "from B" } });

describe("a combined root", () => {
  it("lists every member's content once; same-named folders are merged", async () => {
    const root = await combineRoots(A(), B());
    expect(isCombinedRoot(root)).toBe(true);
    expect(root.name).toBe("Picked + Other");
    expect(await names(root)).toEqual(["a.svg", "b.svg", "onlyA", "shared"]);
    expect(await names(await root.getDirectoryHandle("shared"))).toEqual(["both.txt", "one.svg", "two.svg"]);
    const tree = await readDirTree(root, []);
    expect(tree.children?.map((c) => c.name).sort()).toEqual(["a.svg", "b.svg", "onlyA", "shared"]);
  });

  it("reads by the same relative paths; the first member wins a file both have", async () => {
    const root = await combineRoots(A(), B());
    expect(await readTextAt(root, "shared/two.svg")).toBe("2");
    expect(await readTextAt(root, "shared/both.txt")).toBe("from A");
    expect(await readTextAt(root, "b.svg")).toBe("B");
    await expect(root.getFileHandle("nope.svg")).rejects.toThrow();
  });

  it("writes land in the member that holds the folder; a new root file goes to the first", async () => {
    const a = A(), b = B();
    const root = await combineRoots(a, b);
    await writeFileOverwrite(await root.getDirectoryHandle("shared"), "two.svg.json", new Blob(["meta"]));
    expect((b.children.get("shared") as FakeDir).children.has("two.svg.json")).toBe(true); // beside two.svg
    await writeFileOverwrite(root, "new.json", new Blob(["n"]));
    expect(a.children.has("new.json")).toBe(true);
    await root.removeEntry?.("b.svg");
    expect(b.children.has("b.svg")).toBe(false);
  });

  it("adding to a combined root keeps it flat; the same folder is never added twice", async () => {
    const a = A(), b = B(), c = dir("Third", {});
    const two = await combineRoots(a, b);
    expect(membersOf(await combineRoots(two, c))).toEqual([a, b, c]);
    expect(await combineRoots(two, a)).toBe(two);
    expect(membersOf(a)).toEqual([a]);
  });

  it("says which member holds a path", async () => {
    const a = A(), b = B();
    const root = await combineRoots(a, b);
    expect(await memberHolding(root, "shared/two.svg")).toBe(b);
    expect(await memberHolding(root, "shared/both.txt")).toBe(a);
    expect(await memberHolding(root, "missing/x.svg")).toBeNull();
  });

  it("is kept as its member folders and comes back combined", async () => {
    const a = A(), b = B();
    const packed = packRoot(await combineRoots(a, b));
    expect(isCombinedRoot(packed as never)).toBe(false); // plain data: the browser can store it
    const back = unpackRoot(packed);
    expect(back !== null && membersOf(back)).toEqual([a, b]);
    expect(unpackRoot(packRoot(a))).toBe(a);
    expect(unpackRoot({ combined: 1, members: [] })).toBeNull();
  });

  it("is locked while any member is; one click asks for all", async () => {
    const a = A() as FakeDir & { queryPermission?: unknown; requestPermission?: unknown }, b = B() as typeof a;
    let state = "prompt";
    b.queryPermission = async () => state;
    b.requestPermission = async () => { state = "granted"; return state; };
    const root = await combineRoots(a, b) as unknown as { queryPermission(d: unknown): Promise<string>; requestPermission(d: unknown): Promise<string> };
    expect(await root.queryPermission({ mode: "readwrite" })).toBe("prompt");
    expect(await root.requestPermission({ mode: "readwrite" })).toBe("granted");
    expect(await root.queryPermission({ mode: "readwrite" })).toBe("granted");
  });
});
