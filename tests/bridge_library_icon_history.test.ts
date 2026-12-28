// @vitest-environment node
// bridge_library_icon_history.test.ts — what Generate SVG needs of the database to work with no folder (2026-12-28,
// docs/current/sor/svg-from-database.md): each icon's pair document, the drawings it had before, and one of those made
// the current one again.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary } from "../tools/bridge/library/db.mjs";

type Lib = Record<string, (...a: unknown[]) => unknown>;
interface Pairs { [id: string]: { pair: Record<string, unknown> | null; earlier: number[] } }
const made: string[] = [], open: Array<{ close: () => void }> = [];
afterEach(() => { for (const l of open.splice(0)) l.close(); for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

async function lib(): Promise<{ l: Lib; file: string }> {
  const dir = mkdtempSync(path.join(tmpdir(), "library-history-")), file = path.join(dir, "library.sqlite");
  made.push(dir);
  const got = await openLibrary(file);
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return { l: got.lib as Lib, file };
}
const svg = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M${n} ${n}h9v9z"/></svg>`;
const DIR = "2026-11/sun";
const pairOf = (id: string) => ({
  v: 2, pair: { id, base: "sun", suffix: "_01", dir: DIR }, review: "approved", preferred: null, imageVersions: [{ version: 1, big: "x".repeat(500) }], imagePreferred: 1,
  versions: [1, 2, 3].map((version) => ({ version, status: "generated", review: "approved", svgPath: `_split_output/${DIR}/sun_v${version}.svg` })),
});
const icon = (id: string, version: number, over: Record<string, unknown> = {}) => ({
  id, name: id, label: `Icon ${id}`, style: "base", category: "asset 1", svg: svg(version), fingerprint: `${version}:${version}`, version, title: "Sun", description: "", tags: ["sun"],
  pair: pairOf(id), exportRecord: null, index: null, usage: [], sourceRoot: "a", folder: "Q:\\a", sourcePath: `${DIR}/sun_v${version}.svg`, approvedAt: "2026-12-01T00:00:00.000Z",
  asset: { id, label: "Sun", version, fingerprint: `${version}:${version}`, svgPath: `${DIR}/sun_v${version}.svg`, svgName: `sun_v${version}.svg`, tags: [] }, ...over,
});
const pairs = (l: Lib, ids: string[] | null = null) => l.iconPairs(ids) as Pairs;
const drawings = (l: Lib, ids: string[]) => l.iconDrawings(ids) as Record<string, Record<string, string>>;

describe("an icon's pair document and its earlier drawings", () => {
  it("come without the pictures' history, for all icons or only those asked for", async () => {
    const { l } = await lib();
    l.putIcons([icon("a", 1), icon("b", 1, { pair: null })]);
    const all = pairs(l);
    expect(Object.keys(all).sort()).toEqual(["a", "b"]);
    expect(all.a.pair).toMatchObject({ pair: { id: "a", base: "sun" }, imagePreferred: 1 });
    expect(all.a.pair).not.toHaveProperty("imageVersions");
    expect(all.b).toEqual({ pair: null, earlier: [] });
    expect(Object.keys(pairs(l, ["b", "nobody"]))).toEqual(["b"]);
  });

  it("name the drawings with another number than the current one, newest first; the newest of each number is given", async () => {
    const { l } = await lib();
    l.putIcons([icon("a", 1)]);
    expect(pairs(l).a.earlier).toEqual([]);
    l.putIcons([icon("a", 2)]);
    l.redrawIcon({ id: "a", svg: svg(7), fingerprint: "7:7" }); // version 2 edited: its older drawing has the same number
    expect(pairs(l).a.earlier).toEqual([1]);
    l.putIcons([icon("a", 3)]);
    expect(pairs(l).a.earlier).toEqual([2, 1]);
    expect(pairs(l, ["a"]).a.earlier).toEqual([2, 1]);
    expect(drawings(l, ["a", "nobody"])).toEqual({ a: { 1: svg(1), 2: svg(7) } });
  });

  it("an icon that is taken out has none; one that comes back has them again", async () => {
    const { l } = await lib();
    l.putIcons([icon("a", 1)]);
    l.putIcons([icon("a", 2)]);
    pairs(l);
    l.removeIcons(["a"]);
    expect(pairs(l)).toEqual({});
    expect(drawings(l, ["a"])).toEqual({});
    l.restoreRemoved({ icons: ["a"], packages: [] });
    expect(pairs(l).a.earlier).toEqual([1]);
  });
});

describe("an earlier drawing made the current one", () => {
  it("the icon has it with its number and its file's name; the other one is kept; the rest of the icon stays", async () => {
    const { l, file } = await lib();
    l.putIcons([icon("a", 1)]);
    l.putIcons([icon("a", 3, { usage: [{ artboardId: "board", at: "2026-12-02T00:00:00.000Z" }] })]);
    expect(l.showIconVersion({ id: "a", version: 1 })).toBe(1);
    const [now] = l.listIcons(["a"]) as Array<Record<string, unknown>>;
    expect(now).toMatchObject({ version: 1, sourcePath: `${DIR}/sun_v1.svg`, title: "Sun", folder: "Q:\\a", usedIn: ["board"], asset: { version: 1, svgPath: `${DIR}/sun_v1.svg`, svgName: "sun_v1.svg", label: "Sun" } });
    expect((l.iconSvgs(["a"]) as Record<string, string>).a).toBe(svg(1));
    expect(pairs(l).a).toMatchObject({ pair: { preferred: 1 }, earlier: [3] });
    expect(l.showIconVersion({ id: "a", version: 3 })).toBe(1);
    expect((l.iconSvgs(["a"]) as Record<string, string>).a).toBe(svg(3));
    const db = new DatabaseSync(file, { readOnly: true });
    try { expect(db.prepare("SELECT json_array_length(json_extract(pair_json, '$.imageVersions')) n FROM icons WHERE id = 'a'").get()).toMatchObject({ n: 1 }); } finally { db.close(); }
  });

  it("nothing is changed for a number it does not have, the current one, or an icon that is not there", async () => {
    const { l } = await lib();
    l.putIcons([icon("a", 1)]);
    const before = l.listIcons(["a"]);
    expect([l.showIconVersion({ id: "a", version: 2 }), l.showIconVersion({ id: "a", version: 1 }), l.showIconVersion({ id: "nobody", version: 1 })]).toEqual([0, 1, 0]);
    expect(l.listIcons(["a"])).toEqual(before);
  });

  it("can be taken back with the journal's entry", async () => {
    const { l } = await lib();
    l.putIcons([icon("a", 1)]);
    l.putIcons([icon("a", 3)]);
    l.showIconVersion({ id: "a", version: 1 });
    const [last] = l.listChanges({ limit: 1 }) as Array<{ seq: number; id: string }>;
    expect(l.revertChange(last.seq)).toMatchObject({ ok: true, id: "a" });
    expect(l.listIcons(["a"])).toMatchObject([{ version: 3, sourcePath: `${DIR}/sun_v3.svg` }]);
  });
});
describe("an icon's similarity index (Icons indexing on 🗄 Database)", () => {
  it("is saved with the icon and listed; the icon stays saved when it was, and the journal has no line of it", async () => {
    const { l } = await lib();
    l.putIcons([icon("a", 1)]);
    const before = l.listIcons(["a"]), lines = (l.listChanges({}) as unknown[]).length;
    expect(l.putIconIndex({ id: "a", index: { v: 1, id: "a", vector: [1, 0] } })).toBe(1);
    expect(l.iconIndexes()).toEqual({ a: { v: 1, id: "a", vector: [1, 0] } });
    expect(l.listIcons(["a"])).toEqual(before);
    expect((l.listChanges({}) as unknown[]).length).toBe(lines);
  });

  it("comes back with an icon that was taken out, and nothing is made for an icon that is not there", async () => {
    const { l } = await lib();
    l.putIcons([icon("a", 1)]);
    l.putIconIndex({ id: "a", index: { v: 1, id: "a" } });
    l.removeIcons(["a"]);
    expect(l.putIconIndex({ id: "a", index: { v: 2 } })).toBe(0);
    l.restoreRemoved({ icons: ["a"], packages: [] });
    expect(l.iconIndexes()).toEqual({ a: { v: 1, id: "a" } });
  });
});
