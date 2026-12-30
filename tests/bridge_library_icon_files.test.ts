// @vitest-environment node
// bridge_library_icon_files.test.ts — every SVG version and AI picture of the database's icons, taken from their folder
// into the database (schema 11, 2026-12-30, docs/current/sor/library-db-icon-files.md).
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary } from "../tools/bridge/library/db.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { filesOfPair } from "../tools/bridge/library/iconfiles.mjs";

type Lib = Record<string, (...a: unknown[]) => unknown>;
interface Pairs { [id: string]: { pair: Record<string, unknown> | null; earlier: number[]; pictures?: string[] } }
const made: string[] = [], open: Array<{ close: () => void }> = [];
afterEach(() => { for (const l of open.splice(0)) l.close(); for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

const svg = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M${n} ${n}h9v9z"/></svg>`;
const PNG = (n: number) => Buffer.from([0x89, 0x50, 0x4e, 0x47, n, n, n]);
const DIR = "2026-11/sun";

/** A folder like the user's: the pair's files in `_split_output`, the label without it. */
function folder(): string {
  const root = mkdtempSync(path.join(tmpdir(), "icon-files-"));
  made.push(root);
  const at = path.join(root, "_split_output", DIR);
  mkdirSync(at, { recursive: true });
  for (const n of [1, 2, 3]) writeFileSync(path.join(at, n === 1 ? "sun.svg" : `sun_v${n}.svg`), svg(n));
  writeFileSync(path.join(at, "sun.png"), PNG(1));
  writeFileSync(path.join(at, "sheet.png"), PNG(9));
  writeFileSync(path.join(at, "sun_v2.png"), PNG(2));
  return root;
}

async function lib(): Promise<{ l: Lib; file: string; close: () => void; settled: () => Promise<void> }> {
  const dir = mkdtempSync(path.join(tmpdir(), "library-files-")), file = path.join(dir, "library.sqlite");
  made.push(dir);
  const got = await openLibrary(file);
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return { l: got.lib as Lib, file, close: () => got.lib.close(), settled: () => got.lib.settled() };
}

const pairOf = (id: string) => ({
  v: 2, pair: { id, base: "sun", suffix: "_01", dir: DIR }, review: "approved", preferred: 3,
  ai: { relPath: `${DIR}/sun.png`, name: "sun.png", fingerprint: "7:1" }, source: { relPath: `${DIR}/sheet.png`, name: "sheet.png", fingerprint: "7:2" },
  imageVersions: [{ version: 2, file: `${DIR}/sun_v2.png`, status: "done" }, { version: 3, file: `${DIR}/sun_v3.png`, status: "failed" }], imagePreferred: 2,
  versions: [1, 2, 3, 4].map((version) => ({ version, status: "generated", review: "approved", svgPath: `${DIR}/${version === 1 ? "sun" : `sun_v${version}`}.svg` })),
});
const icon = (id: string, root: string, over: Record<string, unknown> = {}) => ({
  id, name: id, label: `Icon ${id}`, style: "base", category: "asset 1", svg: svg(3), fingerprint: "3:3", version: 3, title: "Sun", description: "", tags: ["sun"],
  pair: pairOf(id), exportRecord: null, index: null, usage: [], sourceRoot: "a", folder: root, sourcePath: `${DIR}/sun_v3.svg`, approvedAt: "2026-12-01T00:00:00.000Z",
  asset: { id, label: "Sun", version: 3, fingerprint: "3:3", svgPath: `${DIR}/sun_v3.svg`, svgName: "sun_v3.svg", tags: [] }, ...over,
});
const pairs = (l: Lib) => l.iconPairs(null) as Pairs;

describe("the files an icon's pair document names", () => {
  it("are its SVG versions but the current one, and its AI source, original and finished regenerated pictures", () => {
    const named = filesOfPair(pairOf("a"), 3);
    expect(named.drawings.map((d: { version: number }) => d.version)).toEqual([1, 2, 4]);
    expect(named.pictures).toEqual([`${DIR}/sun.png`, `${DIR}/sheet.png`, `${DIR}/sun_v2.png`]);
    expect(filesOfPair(null, 1)).toEqual({ drawings: [], pictures: [] });
  });
});

describe("importing an icon's files into the database", () => {
  it("keeps its earlier SVG versions and its AI pictures; the icon itself is not changed", async () => {
    const { l, settled } = await lib(), root = folder();
    l.putIcons([icon("a", root)]);
    await settled(); // a save brings its files along by itself: the same as the import below
    const before = (l.listIcons(["a"]) as Array<{ updatedAt: string }>)[0].updatedAt, changes = (l.listChanges({}) as unknown[]).length;
    const got = await l.importIconFiles(["a", "nobody"]) as Record<string, number>;
    expect(got).toMatchObject({ icons: 1, notInDatabase: 1, drawings: 0, pictures: 0, kept: 5, missing: 1 }); // v4 has no file
    expect(pairs(l).a.earlier).toEqual([2, 1]);
    expect(pairs(l).a.pictures?.sort()).toEqual([`${DIR}/sheet.png`, `${DIR}/sun.png`, `${DIR}/sun_v2.png`]);
    expect(pairs(l).a.pair).toHaveProperty("imageVersions");
    expect(l.iconDrawings(["a"])).toEqual({ a: { 1: svg(1), 2: svg(2) } });
    expect(l.iconPicture("a", `${DIR}/sun_v2.png`)).toEqual({ type: "image/png", bytes: PNG(2) });
    expect(l.iconPicture("a", `${DIR}/nothing.png`)).toBeNull();
    expect((l.listIcons(["a"]) as Array<{ updatedAt: string }>)[0].updatedAt).toBe(before);
    expect((l.listChanges({}) as unknown[]).length).toBe(changes);
  });

  it("reads a file again only when it changed, and keeps the pictures in their own file beside the library", async () => {
    const { l, file, settled } = await lib(), root = folder();
    l.putIcons([icon("a", root)]);
    await settled();
    const at = path.join(root, "_split_output", DIR, "sun_v2.svg");
    writeFileSync(at, svg(22));
    utimesSync(at, new Date(), new Date(Date.now() + 5000));
    expect(await l.importIconFiles(["a"])).toMatchObject({ drawings: 1, pictures: 0, kept: 4 });
    expect((l.iconDrawings(["a"]) as Record<string, Record<string, string>>).a[2]).toBe(svg(22));
    expect(existsSync(path.join(path.dirname(file), "pictures", "library.sqlite"))).toBe(true);
  });

  it("an earlier version taken from its file can be shown again, and the database's own drawing of a number wins over the file", async () => {
    const { l, settled } = await lib(), root = folder();
    l.putIcons([icon("a", root)]);
    await settled();
    expect(l.showIconVersion({ id: "a", version: 1 })).toBe(1);
    expect((l.iconSvgs(["a"]) as Record<string, string>).a).toBe(svg(1));
    expect((l.iconDrawings(["a"]) as Record<string, Record<string, string>>).a[3]).toBe(svg(3));
  });

  it("an icon whose folder is not known, or is gone, has nothing taken and nothing broken", async () => {
    const { l, settled } = await lib();
    l.putIcons([icon("a", "only a name"), icon("b", path.join(tmpdir(), "no-such-folder-here"))]);
    await settled();
    expect(await l.importIconFiles(["a", "b"])).toMatchObject({ icons: 2, drawings: 0, pictures: 0, missing: 12 });
    expect(pairs(l).a).toEqual({ pair: expect.not.objectContaining({ imageVersions: expect.anything() }), earlier: [] });
  });
});
