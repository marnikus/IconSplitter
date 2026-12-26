// @vitest-environment node
// disk_view.test.ts — a scan reads the folder through the helper, and finds the same as through the browser (2026-12-26,
// lib/diskview.ts; docs/current/sor/folder-reading.md). The "browser" here is a set of handles over a real folder that
// count their calls; the helper is its real reader.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { createFolderReader } from "../tools/bridge/folder/disk.mjs";
import type { DiskDir, DiskText, FolderClient } from "../src/lib/diskclient";
import { combineRoots } from "../src/lib/combinedroot";
import { nowReading, openView, type OpenView } from "../src/lib/diskview";
import { newWalkHandles, readDirTree, readTextAt, writeFileOverwrite, type DirHandleLike, type FileHandleLike } from "../src/lib/fs";
import { narrowRoot } from "../src/lib/narrowroot";

let root: string, calls: string[];
const put = (rel: string, text: string) => { mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); writeFileSync(path.join(root, rel), text); };
const gone = () => { throw new DOMException("not there", "NotFoundError"); };

function fileHandle(at: string): FileHandleLike {
  return {
    kind: "file", name: path.basename(at),
    getFile: async () => { calls.push(`getFile ${path.basename(at)}`); const s = statSync(at); return new File([readFileSync(at)], path.basename(at), { lastModified: Math.floor(s.mtimeMs) }); },
    createWritable: async () => ({ write: async (b: Blob) => writeFileSync(at, Buffer.from(await b.arrayBuffer())), close: async () => undefined }),
  };
}
function dirHandle(at: string, permission = "granted"): DirHandleLike & { queryPermission: () => Promise<string> } {
  const kindOf = (name: string) => { try { return statSync(path.join(at, name)).isDirectory() ? "dir" : "file"; } catch { return null; } };
  return {
    kind: "directory", name: path.basename(at), queryPermission: async () => permission,
    getDirectoryHandle: async (name, o) => { calls.push(`dir ${name}`); if (kindOf(name) === null) { if (o?.create !== true) gone(); mkdirSync(path.join(at, name)); } return dirHandle(path.join(at, name)); },
    getFileHandle: async (name, o) => { calls.push(`file ${name}`); if (kindOf(name) === null) { if (o?.create !== true) gone(); writeFileSync(path.join(at, name), ""); } return fileHandle(path.join(at, name)); },
    async *entries() { calls.push(`entries ${path.basename(at)}`); for (const n of readdirSync(at)) yield [n, kindOf(n) === "dir" ? dirHandle(path.join(at, n)) : fileHandle(path.join(at, n))]; },
    removeEntry: async (name) => { rmSync(path.join(at, name)); },
  };
}

/** The helper's own reader behind the page's client, counting requests; `off` = the helper is away. */
function helper() {
  const reader = createFolderReader(), seen = { list: 0, read: [] as number[], off: false, noTexts: false };
  const client: FolderClient = {
    ready: async () => !seen.off,
    open: async (p, proof) => (seen.off ? null : (await reader.open(p, proof)).key ?? null),
    list: async (key, dirs) => { seen.list += 1; return seen.off ? null : reader.list(key, dirs).then((r: { dirs: DiskDir[] }) => r.dirs, () => null); },
    read: async (key, files) => { seen.read.push(files.length); return seen.off || seen.noTexts ? null : reader.read(key, files) as Promise<Array<DiskText | null>>; },
    replace: async () => null,
  };
  return { client, seen };
}
async function opened(from: DirHandleLike, client: FolderClient, dirs?: string[]): Promise<OpenView> {
  const got = await openView(from, { client, pathOf: () => root }, dirs);
  if (!got.ok) throw new Error(got.why);
  calls = [];
  return got;
}

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "disk-view-")); calls = [];
  put("a/x.png", "picture"); put("a/x.svg", "<svg/>"); put("a/x.svg.json", "{\"n\":\"kůň\"}"); put("a/export/export.json", "{}"); put("b/y.png", "p"); put("top.json", "[]");
});
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

describe("a folder read through the helper", () => {
  it("gives the same tree, sizes and times as the browser, without one browser call", async () => {
    const real = dirHandle(root), { client, seen } = helper();
    const wanted = await readDirTree(real, []);
    const view = await opened(real, client), walk = newWalkHandles();
    expect(await readDirTree(view.root, [], { handles: walk })).toEqual(wanted);
    expect(calls).toEqual([]);
    expect(seen).toMatchObject({ list: 1, read: [] });
    expect([...walk.files.keys()].sort()).toEqual(["a/export/export.json", "a/x.png", "a/x.svg", "a/x.svg.json", "b/y.png", "top.json"]);
  });

  it("asks for the texts of one moment in one request", async () => {
    const { client, seen } = helper(), view = await opened(dirHandle(root), client);
    const got = await Promise.all(["a/x.svg", "a/x.svg.json", "top.json", "a/none.json", "gone/z.json"].map((p) => readTextAt(view.root, p)));
    expect(got).toEqual(["<svg/>", "{\"n\":\"kůň\"}", "[]", null, null]);
    expect(seen.read).toEqual([3]); // what is not in the list is not asked for
    expect(calls).toEqual([]);
  });

  it("a picture comes from the browser, and a file is a real File", async () => {
    const { client } = helper(), view = await opened(dirHandle(root), client), a = await view.root.getDirectoryHandle("a");
    expect(await (await (await a.getFileHandle("x.png")).getFile()).text()).toBe("picture");
    expect(calls).toContain("getFile x.png");
    const svg = await (await a.getFileHandle("x.svg")).getFile();
    expect(svg).toBeInstanceOf(File);
    expect([svg.name, svg.size, svg.lastModified]).toEqual(["x.svg", 6, Math.floor(statSync(path.join(root, "a/x.svg")).mtimeMs)]);
    expect(new TextDecoder().decode(await svg.arrayBuffer())).toBe("<svg/>");
  });

  it("writes through the browser", async () => {
    const { client } = helper(), view = await opened(dirHandle(root), client);
    await writeFileOverwrite(await view.root.getDirectoryHandle("a"), "new.json", new Blob(["1"]));
    await view.root.getDirectoryHandle("c", { create: true });
    expect(readFileSync(path.join(root, "a/new.json"), "utf8")).toBe("1");
    expect(statSync(path.join(root, "c")).isDirectory()).toBe(true);
  });

  it("a name written with other capitals is asked of the browser, as Windows would find it", async () => {
    const { client } = helper(), view = await opened(dirHandle(root), client);
    await view.root.getDirectoryHandle("A").catch(() => null);
    expect(calls).toEqual(["dir A"]);
  });

  it("only the asked folders are listed; the way to them needs no question", async () => {
    const { client, seen } = helper(), view = await opened(dirHandle(root), client, ["a"]);
    const tree = await readDirTree(narrowRoot(view.root, "a"), [], { stat: (name) => /\.(svg|json)$/.test(name) }); // as the scans ask: no picture's size
    expect(tree.children?.map((c) => [c.name, c.children?.length])).toEqual([["a", 4]]);
    expect(calls).toEqual([]);
    expect(await Promise.all([1, 2].map(() => readTextAt(view.root, "a/x.svg.json")))).toEqual(["{\"n\":\"kůň\"}", "{\"n\":\"kůň\"}"]);
    await readTextAt(view.root, "a/x.svg.json");
    expect(seen.read).toEqual([1]); // an approval looks at a file twice: it is read once
    expect(await readTextAt(view.root, "top.json")).toBe("[]"); // not in the list: the browser
    expect(calls).toEqual(["file top.json", "getFile top.json"]);
    expect(seen.list).toBe(1);
  });
});

describe("two folders opened as one, only some of their folders asked for (an approval)", () => {
  it("a folder one of them does not have is not looked for in it", async () => {
    const other = mkdtempSync(path.join(os.tmpdir(), "disk-view-b-"));
    try {
      mkdirSync(path.join(other, "day/two"), { recursive: true }); writeFileSync(path.join(other, "day/two/t.svg"), "<svg>two</svg>");
      put("day/one/o.svg", "<svg>one</svg>");
      const joined = await combineRoots(dirHandle(root), dirHandle(other)), { client } = helper();
      const got = await openView(joined, { client, pathOf: (d) => (d.name === path.basename(root) ? root : other) }, ["day/one", "day/two"]);
      if (!got.ok) throw new Error(got.why);
      calls = [];
      for (const [dir, file] of [["day/one", "o.svg"], ["day/two", "t.svg"]]) {
        const tree = await readDirTree(narrowRoot(got.root, dir), []);
        expect(JSON.stringify(tree)).toContain(file);
        expect(await readTextAt(got.root, `${dir}/${file}`)).toBe(dir === "day/one" ? "<svg>one</svg>" : "<svg>two</svg>");
      }
      expect(new Set(calls)).toEqual(new Set(["dir day", "dir one", "dir two"])); // only whether the other one has it: nothing is listed or read by the browser
      got.close();
    } finally { rmSync(other, { recursive: true, force: true }); }
  });
});

describe("after the scan, and when something is wrong", () => {
  it("a closed view is the browser's folder again, and the next scan sees the folder as it is then", async () => {
    const real = dirHandle(root), { client } = helper(), first = await opened(real, client);
    const a = await first.root.getDirectoryHandle("a"), kept = await a.getFileHandle("x.svg");
    first.close();
    put("a/x.svg", "<svg>2</svg>");
    expect(kept.stamp?.()).toBeNull();
    expect(await (await kept.getFile()).text()).toBe("<svg>2</svg>");
    expect(calls).toContain("getFile x.svg");
    const second = await opened(real, client);
    expect(second.root).toBe(first.root); // what is remembered per folder (paircache, scancache) stays valid
    expect(kept.stamp?.()).toMatchObject({ size: 12 });
  });

  it("is what the row reader uses while the scan is on, and only then", async () => {
    const real = dirHandle(root), { client } = helper();
    expect(nowReading(real)).toBe(real);
    const one = await opened(real, client), two = await opened(real, client);
    one.close();
    expect(nowReading(real)).toBe(two.root); // the other scan still reads
    two.close(); two.close();
    expect(nowReading(real)).toBe(real);
  });

  it("a helper that stops answering: the rest is read by the browser", async () => {
    const { client, seen } = helper(), view = await opened(dirHandle(root), client);
    seen.noTexts = true;
    expect(await readTextAt(view.root, "a/x.svg")).toBe("<svg/>");
    expect(await readTextAt(view.root, "top.json")).toBe("[]");
    expect(seen.read).toEqual([1]); // asked once, not again for every file
    expect(calls.filter((c) => c.startsWith("getFile"))).toEqual(["getFile x.svg", "getFile top.json"]);
  });

  it("makes its proof file once per folder and leaves nothing behind", async () => {
    const real = dirHandle(root), { client } = helper();
    (await openView(real, { client, pathOf: () => root }) as OpenView).close();
    expect(calls.filter((c) => c.startsWith("file .check-"))).toHaveLength(1);
    (await opened(real, client)).close();
    expect(calls).toEqual([]);
    expect(readdirSync(root).filter((n) => n.startsWith(".check"))).toEqual([]);
  });

  it("does not open: no path, no right to write, no helper, another folder of that name — and says why", async () => {
    const { client, seen } = helper(), other = mkdtempSync(path.join(os.tmpdir(), "disk-view-"));
    const why = async (handle: DirHandleLike, at: string) => { const got = await openView(handle, { client, pathOf: () => at }); return got.ok ? "opened" : got.why; };
    try {
      expect(await why(dirHandle(root), "")).toMatch(/path/);
      expect(await why(dirHandle(root, "prompt"), root)).toMatch(/write/);
      const real = dirHandle(root);
      expect(await why(real, other)).toMatch(/not the folder/);
      calls = [];
      expect(await why(real, other)).toMatch(/not the folder/);
      expect(calls).toEqual([]); // the same wrong path is not tried again
      expect(await why(real, root)).toBe("opened");
      seen.off = true;
      expect(await why(dirHandle(root), root)).toMatch(/helper/);
      expect(calls.filter((c) => c.startsWith("file .check-"))).toHaveLength(1);
    } finally { rmSync(other, { recursive: true, force: true }); }
  });

  it("a combined root: every member through the helper that can, the others by the browser", async () => {
    const second = mkdtempSync(path.join(os.tmpdir(), "disk-view-two-"));
    try {
      writeFileSync(path.join(second, "z.svg"), "<svg>z</svg>");
      const one = dirHandle(root), two = dirHandle(second), both = await combineRoots(one, two), { client } = helper();
      const got = await openView(both, { client, pathOf: (h) => (h === one ? root : "") });
      if (!got.ok) throw new Error(got.why);
      calls = [];
      expect(await readDirTree(got.root, [])).toEqual({ ...await readDirTree(both, []) });
      expect(await readTextAt(got.root, "z.svg")).toBe("<svg>z</svg>");
      expect(await readTextAt(got.root, "a/x.svg")).toBe("<svg/>");
      got.close();
      expect(nowReading(both)).toBe(both);
    } finally { rmSync(second, { recursive: true, force: true }); }
  });
});
