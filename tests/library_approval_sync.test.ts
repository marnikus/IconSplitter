// @vitest-environment happy-dom
// library_approval_sync.test.ts — an approval reaches the library database by
// itself (2026-12-18, stage 3 of docs/current/sor/library-db.md; user: "SVG
// saved as approved, then it goes in the DB"). Every item decision the app
// writes is announced (svg/reviewundo); on 📁 Folders the follower here
// saves an approved item's icon — found by the SAME rules as a folder scan, but
// reading only that item's own folder — and removes an item whose approval was
// taken back. Undo and Redo announce the same way, so they are followed too.
// On 🗄 Database the decision is in the database already: no folder is read
// (2026-12-28, database-without-folders.md).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadHandles } from "../src/batch/store";
import { narrowRoot } from "../src/lib/narrowroot";
import { serializePairMeta, withReview } from "../src/lib/pairmeta";
import { onLibraryChanged, syncReviewsToLibrary } from "../src/library/approvalsync";
import { discoverBuilderAssets } from "../src/svgBuilder/discovery";
import { clearScanCaches } from "../src/svgBuilder/scancache";
import { setLibraryMode } from "../src/state/librarymode";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { svgVersion } from "./helpers/svgpair";

vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, loadHandles: vi.fn(actual.loadHandles) };
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';

/** <root>/day/<stem>/ holds one approved pair each; the listing of every folder is counted. */
function library(stems: string[]): { root: FakeDir; listed: string[]; metaPath: (stem: string) => string; id: (stem: string) => string } {
  const listed: string[] = [];
  const counting = (name: string): FakeDir => {
    const d = new FakeDir(name);
    const entries = d.entries.bind(d);
    d.entries = async function* () { listed.push(name); yield* entries(); } as typeof d.entries;
    return d;
  };
  const root = counting("lib"), day = counting("day");
  root.children.set("day", day);
  const ids = new Map<string, string>();
  for (const stem of stems) {
    const rel = `day/${stem}`, d = counting(stem);
    day.children.set(stem, d);
    const pair = pairFile(rel, `${stem}_AI.png`, { versions: [svgVersion(`${rel}/${stem}_AI.svg`, { version: 1, review: "approved" })] });
    ids.set(stem, pair.id);
    const meta = serializePairMeta(pair);
    d.children.set(`${stem}_AI.png`, new FakeFile(`${stem}_AI.png`, 20, 3100, "ai"));
    d.children.set(`${stem}_AI.svg`, new FakeFile(`${stem}_AI.svg`, SVG.length, 3400, SVG));
    d.children.set(`${stem}_AI.svg.json`, new FakeFile(`${stem}_AI.svg.json`, meta.length, 3500, meta));
  }
  return { root, listed, metaPath: (stem) => `day/${stem}/${stem}_AI.svg.json`, id: (stem) => ids.get(stem)! };
}

type Call = { path: string; body: Record<string, unknown> };
let calls: Call[] = [];
beforeEach(() => {
  localStorage.clear();
  clearScanCaches();
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body === undefined ? {} : JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ path: new URL(url).pathname, body });
    return new Response(JSON.stringify({ ok: true, available: true, saved: 1, removed: 1 }), { status: 200 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("one item's folder as a root", () => {
  it("a scan through it finds that item with its paths from the real root, and lists no other item's folder", async () => {
    const lib = library(["apple", "bread", "cake"]);
    const found = await discoverBuilderAssets(narrowRoot(lib.root, "day/bread"));
    expect(found.assets.map((a) => [a.id, a.svgPath])).toEqual([[lib.id("bread"), "day/bread/bread_AI.svg"]]);
    expect(lib.listed).not.toContain("apple");
    expect(lib.listed).not.toContain("cake");
  });
  it("a folder that is not there is an empty root", async () => {
    const lib = library(["apple"]);
    expect((await discoverBuilderAssets(narrowRoot(lib.root, "day/nope"))).assets).toEqual([]);
  });
});

describe("decisions followed into the database", () => {
  const placeIn = (lib: ReturnType<typeof library>) => async (rec: { id: string }) => {
    const stem = ["apple", "bread", "cake"].find((s) => lib.id(s) === rec.id);
    return stem === undefined ? null : { root: lib.root, metaPath: lib.metaPath(stem) };
  };

  it("an approved item is saved whole; one whose approval was taken back is removed; listeners are told", async () => {
    setLibraryMode("folder");
    const lib = library(["apple", "bread"]);
    const told = vi.fn();
    const off = onLibraryChanged(told);
    const out = await syncReviewsToLibrary([{ id: lib.id("apple"), review: "approved" }, { id: lib.id("bread"), review: "declined" }], { placeOf: placeIn(lib) });
    off();
    expect(out).toEqual({ saved: 1, removed: 1, notReady: 0, failed: null });
    const put = calls.find((c) => c.path === "/library/icons/put")!.body.icons as Array<Record<string, unknown>>;
    expect(put).toHaveLength(1);
    expect(put[0]).toMatchObject({ id: lib.id("apple"), svg: SVG, sourceRoot: "lib", sourcePath: "day/apple/apple_AI.svg" });
    expect((put[0].pair as { pair: { id: string } }).pair.id).toBe(lib.id("apple"));
    expect((put[0].asset as { id: string }).id).toBe(lib.id("apple"));
    expect(calls.find((c) => c.path === "/library/icons/remove")!.body).toEqual({ ids: [lib.id("bread")], declined: [lib.id("bread")] });
    expect(told.mock.calls).toEqual([[{ saved: [lib.id("apple")], removed: [lib.id("bread")] }]]); // once, and only these (2026-12-25)
  });

  it("an approved item with no usable SVG is counted, not sent", async () => {
    setLibraryMode("folder");
    const lib = library(["apple"]);
    const dir = (lib.root.children.get("day") as FakeDir).children.get("apple") as FakeDir;
    const declined = serializePairMeta(withReview(pairFile("day/apple", "apple_AI.png", { versions: [svgVersion("day/apple/apple_AI.svg", { version: 1 })] }), "declined"));
    dir.children.set("apple_AI.svg.json", new FakeFile("apple_AI.svg.json", declined.length, 3600, declined));
    const out = await syncReviewsToLibrary([{ id: lib.id("apple"), review: "approved" }], { placeOf: placeIn(lib) });
    expect(out).toMatchObject({ saved: 0, notReady: 1 });
    expect(calls.some((c) => c.path === "/library/icons/put")).toBe(false);
  });

  it("a style in a folder inside its icon's own is read with the icon, not once more", async () => {
    setLibraryMode("folder");
    const lib = library(["apple"]), apple = (lib.root.children.get("day") as FakeDir).children.get("apple") as FakeDir;
    const wiggle = new FakeDir("_wiggle"), entries = wiggle.entries.bind(wiggle);
    wiggle.entries = async function* () { lib.listed.push("_wiggle"); yield* entries(); } as typeof wiggle.entries;
    apple.children.set("_wiggle", wiggle);
    const styled = pairFile("day/apple/_wiggle", "apple_wiggle.png", { versions: [svgVersion("day/apple/_wiggle/apple_wiggle.svg", { version: 1, review: "approved" })] }), text = serializePairMeta(styled);
    for (const f of [new FakeFile("apple_wiggle.png", 20, 3100, "ai"), new FakeFile("apple_wiggle.svg", SVG.length, 3400, SVG), new FakeFile("apple_wiggle.svg.json", text.length, 3500, text)]) wiggle.children.set(f.name, f);
    const at = (metaPath: string) => ({ handleKey: "x", metaPath });
    // the style first: the order of the clicks does not matter
    const recs = [{ id: styled.id, review: "approved" as const, at: at("day/apple/_wiggle/apple_wiggle.svg.json") }, { id: lib.id("apple"), review: "approved" as const, at: at(lib.metaPath("apple")) }];
    lib.listed.length = 0;
    const out = await syncReviewsToLibrary(recs, { placeOf: async (rec) => ({ root: lib.root, metaPath: rec.at!.metaPath }) });
    expect(out).toMatchObject({ saved: 2, notReady: 0, failed: null });
    expect(lib.listed.filter((n) => n === "_wiggle")).toHaveLength(1);
    const icons = calls.filter((c) => c.path === "/library/icons/put").flatMap((c) => c.body.icons as Array<{ id: string; sourcePath: string }>);
    expect(icons.map((i) => i.sourcePath).sort()).toEqual(["day/apple/_wiggle/apple_wiggle.svg", "day/apple/apple_AI.svg"]);
  });

  it("many at once: each folder is read once, icons are sent in groups, and the rows hear of every group", async () => {
    setLibraryMode("folder");
    const lib = library(Array.from({ length: 60 }, (_, i) => `icon${i}`)), day = lib.root.children.get("day") as FakeDir;
    // icon0's folder holds a second pair
    const both = day.children.get("icon0") as FakeDir;
    const twin = pairFile("day/icon0", "twin_AI.png", { versions: [svgVersion("day/icon0/twin_AI.svg", { version: 1, review: "approved" })] }), text = serializePairMeta(twin);
    for (const f of [new FakeFile("twin_AI.png", 20, 3100, "ai"), new FakeFile("twin_AI.svg", SVG.length, 3400, SVG), new FakeFile("twin_AI.svg.json", text.length, 3500, text)]) both.children.set(f.name, f);
    const recs = [...Array.from({ length: 60 }, (_, i) => ({ id: lib.id(`icon${i}`), review: "approved" as const, at: { handleKey: "x", metaPath: lib.metaPath(`icon${i}`) } })), { id: twin.id, review: "approved" as const, at: { handleKey: "x", metaPath: "day/icon0/twin_AI.svg.json" } }];
    const told = vi.fn(), off = onLibraryChanged(told);
    lib.listed.length = 0;
    const out = await syncReviewsToLibrary(recs, { placeOf: async (rec) => ({ root: lib.root, metaPath: rec.at!.metaPath }) });
    off();
    expect(out).toMatchObject({ saved: 61, notReady: 0, failed: null });
    expect(lib.listed.filter((n) => n === "icon0").length).toBeLessThanOrEqual(lib.listed.filter((n) => n === "icon1").length); // two icons, one reading
    const sent = calls.filter((c) => c.path === "/library/icons/put").map((c) => (c.body.icons as unknown[]).length);
    expect(sent.reduce((a, b) => a + b, 0)).toBe(61);
    expect(Math.max(...sent)).toBeLessThanOrEqual(50);
    expect(told).toHaveBeenCalledTimes(sent.length);
    expect(told.mock.calls.flatMap(([news]) => (news as { saved: string[] }).saved).sort()).toEqual(recs.map((r) => r.id).sort());
  });

  it("the browser's store hands out a new object for the same folder each time: it is one folder all the same", async () => {
    setLibraryMode("folder"); // 1,407 icons went in 1,407 requests, 112 s instead of 3 (2026-12-26)
    const lib = library(Array.from({ length: 60 }, (_, i) => `icon${i}`));
    vi.mocked(loadHandles).mockImplementation(async () => ({ source: Object.create(lib.root) as FakeDir }));
    const recs = Array.from({ length: 60 }, (_, i) => ({ id: lib.id(`icon${i}`), review: "approved" as const, at: { handleKey: "__svg__", metaPath: lib.metaPath(`icon${i}`) } }));
    expect(await syncReviewsToLibrary(recs)).toMatchObject({ saved: 60, notReady: 0, failed: null });
    expect(calls.filter((c) => c.path === "/library/icons/put").length).toBeLessThanOrEqual(3);
    expect(vi.mocked(loadHandles)).toHaveBeenCalledTimes(1);
    vi.mocked(loadHandles).mockReset();
  });

  it("on 🗄 Database no folder is read and nothing is sent: the decision is there already", async () => {
    setLibraryMode("database");
    const lib = library(["apple"]);
    const out = await syncReviewsToLibrary([{ id: lib.id("apple"), review: "approved" }], { placeOf: placeIn(lib) });
    expect(out).toEqual({ saved: 0, removed: 0, notReady: 0, failed: null });
    expect([calls, lib.listed]).toEqual([[], []]);
  });

  it("a helper without a database: the reason, before any folder is read", async () => {
    setLibraryMode("folder");
    const lib = library(["apple"]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, available: false, reason: "no library yet" }), { status: 200 })));
    const out = await syncReviewsToLibrary([{ id: lib.id("apple"), review: "approved" }], { placeOf: placeIn(lib) });
    expect(out).toMatchObject({ saved: 0, failed: "no library yet" });
    expect(lib.listed).toEqual([]);
  });

  it("a helper that refuses is a reason, never a throw", async () => {
    setLibraryMode("folder");
    const lib = library(["apple"]);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const out = await syncReviewsToLibrary([{ id: lib.id("apple"), review: "approved" }], { placeOf: placeIn(lib) });
    expect(out.saved).toBe(0);
    expect(out.failed).toMatch(/helper is not running/);
  });
});
