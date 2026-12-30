// @vitest-environment node
// bridge_library_twins.test.ts — one icon that is in the database twice (2026-12-30, tools/bridge/library/twins.mjs,
// docs/current/sor/library-db-twins.md; user: "I have duplicates now in DB, can you remove them? find all of them"). The same
// icon came from two copies of its folder and had two ids: they become one row, nothing that hangs on either is lost, and
// what comes later from another copy is no second icon.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary } from "../tools/bridge/library/db.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { closeLibraries, handleLibrary } from "../tools/bridge/library/routes.mjs";

const svg = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M${n} ${n}h9v9z"/></svg>`;
const DAY = "2026-11/2026-11-09", T1 = "2026-12-01T00:00:00.000Z";
interface Over { front?: string; name?: string; split?: string; style?: string; version?: number; drawing?: number; asset?: object; title?: string; index?: unknown }
/** An icon as the app sends it. `front`: the folders in front of the dated one, other for each copy; its id is made from the whole path. */
const icon = (id: string, { front = "", name = "roll", split = "_01", style = "base", version = 1, drawing = version, asset = {}, title = "", index = null }: Over = {}) => {
  const dir = `${front}${DAY}/${name}/split${split}${style === "base" ? "" : `/_${style}`}`, at = `${dir}/${name}${split}_v${version}.svg`;
  return {
    id, name: `${name}${split}_v${version}`, label: `Label ${id}`, style, category: name, svg: svg(drawing), fingerprint: `${version}:${version}`, version, title, description: "", tags: [], exportRecord: null, index,
    sourceRoot: "a", folder: "F:\\icons\\Picked", sourcePath: at, asset: { id, base: name, suffix: split, label: `Label ${id}`, svgPath: at, version, tags: [], ...asset },
    pair: { v: 2, pair: { id, base: name, suffix: split, dir }, preferred: version, versions: [{ version, svgPath: at }] },
  };
};
const board = (id: string, placedIds: string[], over: object = {}) => ({ id, templateId: "tpl", name: `Board ${id}`, folder: null, exportedAt: T1, uploadName: null, json: { id, name: `Board ${id}`, templateId: "tpl", placedIds, lockedIds: [], countedIds: placedIds, heroIconId: null, ...over } });
const files = (id: string) => ({ id, kind: "icon", exportDir: `${id}/export`, stem: `Nice_${id}`, svg: svg(1), epsBase64: "AAAA", sheet: null, record: { v: 1, pair: { id }, source: { version: 1 }, timestamps: { committedAt: T1 } } });
const sheetFiles = (id: string, icons: string[]) => ({ ...files(id), kind: "sheet", record: { v: 1, timestamps: { committedAt: T1 }, icons: Object.fromEntries(icons.map((i) => [i, "0123456789abcdef"])) } });

let dir: string, file: string, l: any;
beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "twins-"));
  file = path.join(dir, "library.sqlite");
  l = (await openLibrary(file)).lib;
});
afterEach(async () => { await closeLibraries(); l.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });

/** As older helpers left them: each copy a row of its own. A copy is told by its folder in front, so it is put in first under another one. */
async function twice(...icons: Array<ReturnType<typeof icon>>): Promise<void> {
  l.putIcons(icons.map((i) => ({ ...i, asset: { ...i.asset, base: "" } }))); // without its base name nobody can tell yet
  await l.settled();
  l.close();
  const db = new DatabaseSync(file);
  for (const i of icons) db.prepare("UPDATE icons SET asset_json = ? WHERE id = ?").run(JSON.stringify(i.asset), i.id);
  db.exec("DELETE FROM icon_rows");
  db.close();
  l = (await openLibrary(file)).lib;
}
const sql = (text: string, ...args: Array<string | number>) => { const db = new DatabaseSync(file); try { return db.prepare(text).all(...args).map((r) => ({ ...r })); } finally { db.close(); } };
const change = (text: string, ...args: Array<string | number>) => { const db = new DatabaseSync(file); try { db.prepare(text).run(...args); } finally { db.close(); } };
const ids = (): string[] => l.listIcons().map((i: { id: string }) => i.id).sort();
const sheet = (id: string) => l.listArtboards().find((a: { id: string }) => a.id === id).json;
const shown = (id: string) => [l.listIcons([id])[0].version, l.iconSvgs([id])[id]];
const COPY = "_split_output/";

describe("the same icon under two ids", () => {
  it("is found by where it was made: the dated folder, its name and its style — whatever folders are in front", async () => {
    await twice(icon("a"), icon("b", { front: COPY }), icon("a~wiggle", { style: "wiggle" }), icon("b~wiggle", { style: "wiggle", front: "_split_output/work_6/" }),
      icon("c", { split: "_02" }), icon("d", { name: "bread" }), icon("e", { name: "bread", split: "_02", front: COPY }));
    const { twins, left } = l.listTwins();
    expect(twins.map((t: { keep: string; gone: string; same: boolean }) => [t.keep, t.gone, t.same]).sort()).toEqual([["a", "b", true], ["a~wiggle", "b~wiggle", true]]);
    expect(left).toEqual([]);
    expect(ids()).toHaveLength(7); // looking changes nothing
  });

  it("becomes one: its sheets, their banner, its use and its finished sheets follow, and no sheet waits", async () => {
    await twice(icon("a"), icon("b", { front: COPY }), icon("c", { split: "_02" }));
    l.putArtboards({ items: [board("s1", ["a", "c"]), board("s2", ["b", "~empty:1", "c"], { heroIconId: "b", lockedIds: ["b"], captionTexts: { b: "Roll" } }), board("s3", ["c"])] });
    l.putPackages({ items: [files("a"), sheetFiles("s2", ["b", "c"])] });
    const other = JSON.stringify(sheet("s3"));
    expect(l.mergeTwins()).toEqual({ merged: 1, redrawn: 0, artboards: 1, left: [] });
    expect(ids()).toEqual(["a", "c"]);
    expect(sheet("s2")).toMatchObject({ placedIds: ["a", "~empty:1", "c"], heroIconId: "a", lockedIds: ["a"], captionTexts: { a: "Roll" } });
    expect(JSON.stringify(sheet("s3"))).toBe(other);
    expect(l.artboardsWith("a")).toEqual(["s1", "s2"]);
    expect(l.listIcons(["a"])[0].usedIn.sort()).toEqual(["s1", "s2"]);
    expect(sql("SELECT package_id, icon_id FROM package_icons ORDER BY 1, 2")).toEqual([{ package_id: "a", icon_id: "a" }, { package_id: "s2", icon_id: "a" }, { package_id: "s2", icon_id: "c" }]);
    expect(l.removedIcons()).toEqual({}); // it did not leave: no sheet says an icon was deleted
    expect(l.fileLinks().s2.waits).toBeUndefined();
    expect(l.mergeTwins()).toEqual({ merged: 0, redrawn: 0, artboards: 0, left: [] }); // once more finds nothing
  });

  it("the one with finished files stays: badges and upload history hang on its id", async () => {
    await twice(icon("a"), icon("b", { front: COPY }), icon("a~wiggle", { style: "wiggle" }), icon("b~wiggle", { style: "wiggle", front: COPY }));
    l.putArtboards({ items: [board("s1", ["a"]), board("s2", ["a"])] });
    l.putPackages({ items: [files("b")] });
    l.mergeTwins();
    expect(ids()).toEqual(["b", "b~wiggle"]); // its style stays with it
    expect(sheet("s1").placedIds).toEqual(["b"]);
    expect(Object.keys(l.savedPackages())).toEqual(["b"]);
  });

  it("two that both have finished files are left as they are, and named", async () => {
    await twice(icon("a"), icon("b", { front: COPY }));
    l.putPackages({ items: [files("a"), files("b")] });
    expect(l.mergeTwins()).toEqual({ merged: 0, redrawn: 0, artboards: 0, left: [{ keep: "a", gone: "b", reason: "both have finished files" }] });
    expect(ids()).toEqual(["a", "b"]);
  });

  it("without any files the one with more styles stays, all of them of one id", async () => {
    await twice(icon("a", { front: COPY }), icon("a~wiggle", { style: "wiggle", front: COPY }), icon("b"), icon("b~bold", { style: "bold" }), icon("b~wiggle", { style: "wiggle" }));
    l.putArtboards({ items: [board("s1", ["a~wiggle"])] });
    l.mergeTwins();
    expect(ids()).toEqual(["b", "b~bold", "b~wiggle"]);
  });
});

describe("two copies with another drawing", () => {
  it("the higher number of one import wins, the earlier one stays as an earlier version", async () => {
    await twice(icon("a", { version: 2, title: "Bread roll" }), icon("b", { front: COPY, version: 4 }));
    l.putPackages({ items: [files("a")] });
    expect(l.mergeTwins()).toMatchObject({ merged: 1, redrawn: 1 });
    expect(shown("a")).toEqual([4, svg(4)]);
    expect(l.listIcons(["a"])[0]).toMatchObject({ title: "Bread roll", label: "Label a", asset: { id: "a", version: 4 }, sourcePath: expect.stringContaining("_v4.svg") });
    expect(l.iconPairs(["a"]).a.earlier).toEqual([2]);
    expect(l.iconDrawings(["a"]).a).toEqual({ 2: svg(2) });
    expect(l.showIconVersion({ id: "a", version: 2 })).toBe(1); // it can be chosen again
    expect(shown("a")).toEqual([2, svg(2)]);
  });

  it("the same number with two drawings: both can still be chosen", async () => {
    await twice(icon("a", { version: 2 }), icon("b", { front: COPY, version: 2, drawing: 7 }));
    expect(l.mergeTwins()).toMatchObject({ merged: 1, redrawn: 0 });
    expect(shown("a")).toEqual([2, svg(2)]);
    expect(l.iconDrawings(["a"]).a).toEqual({ 3: svg(7) });
  });

  it("a later choice of the user wins over a higher number", async () => {
    await twice(icon("a", { version: 2 }), icon("b", { front: COPY, version: 3 }));
    change("UPDATE icons SET updated_at = '2026-12-27T00:37:00.000Z' WHERE id = 'b'");
    change("UPDATE icon_rows SET at = '2026-12-27T00:37:00.000Z' WHERE id = 'b'");
    expect(l.listTwins().twins).toMatchObject([{ keep: "a", gone: "b", same: false }]);
    expect(l.mergeTwins()).toMatchObject({ merged: 1, redrawn: 0 });
    expect(shown("a")).toEqual([2, svg(2)]);
    expect(l.iconDrawings(["a"]).a).toEqual({ 3: svg(3) });
  });

  it("what only the other one has comes along: versions, pictures, its similarity index", async () => {
    await twice(icon("a", { version: 3 }), icon("b", { front: COPY, version: 3, index: { v: 1, mark: "kept" } }));
    const drawn = "INSERT INTO icon_drawings (icon_id, version, path, svg, size, mtime, imported_at) VALUES (?, ?, ?, ?, 5, 6, 'x')", pic = "INSERT INTO icon_pictures (icon_id, path, sha, size, mtime, imported_at) VALUES (?, ?, ?, 1, 1, 'x')";
    change(drawn, "a", 1, "a_v1.svg", svg(1));
    change(drawn, "b", 1, "b_v1.svg", svg(9)); // another drawing of the same number: the kept one's stays, this one gets a free number
    change(drawn, "b", 2, "b_v2.svg", svg(2));
    change("UPDATE icons SET pair_json = json_set(pair_json, '$.ai', json('{\"relPath\":\"p/ai.png\"}'), '$.imageVersions', json('[{\"version\":1,\"status\":\"done\",\"file\":\"p/one.png\"}]')) WHERE id = 'b'");
    change(pic, "a", "q/ai.png", "sha-ai");
    change(pic, "b", "p/ai.png", "sha-ai"); // the same picture under another path is not taken twice
    change(pic, "b", "p/one.png", "sha-one");
    l.mergeTwins();
    expect(l.iconDrawings(["a"]).a).toEqual({ 1: svg(1), 2: svg(2), 4: svg(9) });
    expect(l.iconPairs(["a"]).a.earlier).toEqual([4, 2, 1]);
    expect(sql("SELECT path, sha FROM icon_pictures ORDER BY path")).toEqual([{ path: "p/one.png", sha: "sha-one" }, { path: "q/ai.png", sha: "sha-ai" }]);
    expect(l.iconIndexes(["a"]).a).toEqual({ v: 1, mark: "kept" });
    expect(sql("SELECT count(*) n FROM icon_drawings WHERE icon_id = 'b'")).toEqual([{ n: 0 }]);
  });
});

describe("a copy that comes later", () => {
  it("is no second icon: known by where it was made; sheets that name it show the one there is", () => {
    l.putIcons([icon("a")]);
    expect(l.putIcons([icon("b", { front: COPY }), icon("c", { split: "_02" })])).toBe(1);
    expect(ids()).toEqual(["a", "c"]);
    l.putArtboards({ items: [board("s1", ["b", "c"])] });
    expect(sheet("s1").placedIds).toEqual(["a", "c"]);
    expect(l.listTwins().twins).toEqual([]);
  });

  it("two copies in one save are one icon", () => {
    expect(l.putIcons([icon("a"), icon("b", { front: COPY })])).toBe(1);
    expect(ids()).toEqual(["a"]);
  });

  it("with a newer version it redraws the one there is; with an older one it changes nothing", () => {
    l.putIcons([icon("a", { version: 2, title: "Bread roll" })]);
    expect(l.putIcons([icon("b", { front: COPY, version: 3 })])).toBe(1);
    expect([ids(), shown("a"), l.listIcons()[0].title]).toEqual([["a"], [3, svg(3)], "Bread roll"]);
    expect(l.putIcons([icon("b", { front: COPY, version: 1 })])).toBe(0);
    expect(shown("a")).toEqual([3, svg(3)]);
  });

  it("an icon without a dated folder or a base name is never taken for another", () => {
    const loose = (id: string) => ({ ...icon(id), sourcePath: "icons/roll.svg" });
    expect(l.putIcons([loose("a"), loose("b"), icon("c", { asset: { base: "" } }), icon("d", { front: COPY, asset: { base: "" } })])).toBe(4);
    expect(ids()).toHaveLength(4);
  });

  it("a decision on the copy is one on the icon: declined it leaves, approved again it is back", () => {
    l.putIcons([icon("a")]);
    l.putIcons([icon("b", { front: COPY })]);
    l.putPackages({ items: [files("a")] });
    expect(l.takeOut({ ids: ["b"], declined: ["b"] })).toMatchObject({ removed: 1, packages: ["a"] });
    expect(ids()).toEqual([]);
    expect(l.restoreRemoved({ icons: ["b"], packages: ["b"] })).toMatchObject({ icons: ["a"], packages: ["a"] });
    expect(ids()).toEqual(["a"]);
    l.takeOut({ ids: ["a"], declined: ["a"] });
    expect(l.putIcons([icon("b", { front: COPY })])).toBe(1); // ✓ on 📁 Folders
    expect(l.listIcons()).toMatchObject([{ id: "a", asset: { id: "a" } }]);
  });
});

it("POST /library/icons/twins lists them, and makes them one when asked to", async () => {
  await twice(icon("a"), icon("b", { front: COPY }));
  let out: { status: number; body: Record<string, unknown> } = { status: 0, body: {} };
  const json = (_res: unknown, status: number, body: Record<string, unknown>) => { out = { status, body }; return 0; };
  const post = (body: object) => handleLibrary({ method: "POST" }, {}, "/library/icons/twins", { readBody: async () => JSON.stringify(body), json, file });
  await post({});
  expect(out).toMatchObject({ status: 200, body: { twins: [{ keep: "a", gone: "b", same: true }], left: [] } });
  expect(ids()).toHaveLength(2);
  await post({ merge: true });
  expect(out).toMatchObject({ status: 200, body: { merged: 1, left: [] } });
  expect(ids()).toEqual(["a"]);
});
