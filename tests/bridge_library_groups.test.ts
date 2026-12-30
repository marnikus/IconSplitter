// @vitest-environment node
// bridge_library_groups.test.ts — groups of icons kept only in the library database (schema 11, 2026-12-30,
// docs/current/sor/library-db-groups.md; user: "use only groups and it a virtual group where icons belong but not use any
// folders"). Each icon is in exactly one group; "Ungrouped" holds the others. The folder names become groups once, when a
// database from before is opened; after that a group has no link to any folder.
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { LIBRARY_SCHEMA, openLibrary } from "../tools/bridge/library/db.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { closeLibraries, handleLibrary } from "../tools/bridge/library/routes.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const PICKED = "Q:\\no such drive\\food_batch_7\\Picked", TEST6 = "Q:\\no such drive\\test_process_6", OTHER_PICKED = "Q:\\elsewhere\\Picked";
type Group = { id: number; name: string; count: number };
type Lib = Record<string, (...a: any[]) => any>;
const made: string[] = [], open: Array<{ close: () => void }> = [];
afterEach(async () => { for (const l of open.splice(0)) l.close(); await closeLibraries(); for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true, maxRetries: 5 }); });

const tempFile = () => { const d = mkdtempSync(path.join(tmpdir(), "library-groups-")); made.push(d); return path.join(d, "library.sqlite"); };
async function lib(file: string): Promise<Lib> {
  const got = await openLibrary(file);
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib as Lib;
}
const shut = (l: Lib) => { open.splice(open.indexOf(l as never), 1); l.close(); };
const icon = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: id, label: `Icon ${id}`, style: "base", category: "asset 1", svg: SVG, fingerprint: "1:1", version: 1, title: "", description: "", tags: [],
  pair: null, exportRecord: null, index: null, usage: [], sourceRoot: "a", sourcePath: `2026-11/${id}/${id}.svg`, approvedAt: "2026-12-01T00:00:00.000Z", ...over,
});
const ask = (file: string, sql: string) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(sql).all().map((r) => ({ ...r })); } finally { db.close(); } };
const write = (file: string, sql: string) => { const db = new DatabaseSync(file); try { db.exec(sql); } finally { db.close(); } };
const groupOf = (l: Lib) => Object.fromEntries((l.listIcons() as Array<{ id: string; group: string }>).map((i) => [i.id, i.group]));
const counts = (l: Lib) => Object.fromEntries((l.listGroups() as Group[]).map((g) => [g.name, g.count]));
const idOf = (l: Lib, name: string) => (l.listGroups() as Group[]).find((g) => g.name === name)?.id;

/** A database as schema 10 left it: icons with their folder label, no groups. */
async function schema10(file: string, icons: Array<Record<string, unknown>>) {
  const l = await lib(file);
  l.putIcons(icons);
  shut(l);
  write(file, "DROP TRIGGER icon_group_gone; DROP TABLE icon_group_members; DROP TABLE icon_groups; DELETE FROM meta WHERE key = 'groups'; UPDATE meta SET value = '10' WHERE key = 'schema'");
}
const backups = (file: string) => readdirSync(path.dirname(file)).filter((f) => f.startsWith("library.sqlite.before-groups-"));

describe("a database from before gets its groups once", () => {
  it("each icon goes into the group named after its folder; a copy of the file is made first", async () => {
    const file = tempFile();
    await schema10(file, [icon("a", { folder: PICKED }), icon("b", { folder: PICKED }), icon("c", { folder: TEST6 })]);
    const l = await lib(file);
    expect(LIBRARY_SCHEMA).toBe(13);
    expect(groupOf(l)).toEqual({ a: "Picked", b: "Picked", c: "test_process_6" });
    expect(counts(l)).toEqual({ Ungrouped: 0, Picked: 2, test_process_6: 1 });
    expect(backups(file)).toHaveLength(1);
    expect(ask(path.join(path.dirname(file), backups(file)[0]), "SELECT count(*) AS n FROM icons")).toEqual([{ n: 3 }]);
    expect(ask(file, "SELECT folder FROM icons ORDER BY id").map((r) => r.folder)).toEqual([PICKED, PICKED, TEST6]); // nothing is taken away
  });

  it("opened again: nothing changes, and no second copy", async () => {
    const file = tempFile();
    await schema10(file, [icon("a", { folder: PICKED }), icon("c", { folder: TEST6 })]);
    shut(await lib(file));
    const before = ask(file, "SELECT * FROM icon_groups ORDER BY id"), journal = ask(file, "SELECT count(*) AS n FROM changes");
    const l = await lib(file);
    expect(ask(file, "SELECT * FROM icon_groups ORDER BY id")).toEqual(before);
    expect(ask(file, "SELECT count(*) AS n FROM changes")).toEqual(journal);
    expect(groupOf(l)).toEqual({ a: "Picked", c: "test_process_6" });
    expect(backups(file)).toHaveLength(1);
  });

  it("two folders with the same name are two groups; an icon without a folder is Ungrouped", async () => {
    const file = tempFile();
    await schema10(file, [icon("a", { folder: PICKED }), icon("b", { folder: OTHER_PICKED }), icon("c")]);
    const l = await lib(file);
    expect(groupOf(l)).toEqual({ a: "food_batch_7 › Picked", b: "elsewhere › Picked", c: "Ungrouped" });
  });

  it("a new database needs no copy", async () => {
    const file = tempFile();
    await lib(file);
    expect(backups(file)).toEqual([]);
  });
});

describe("groups after that", () => {
  it("a new icon goes to Ungrouped, never to a folder's group; a later save keeps its group", async () => {
    const file = tempFile();
    await schema10(file, [icon("a", { folder: PICKED })]);
    const l = await lib(file);
    l.putIcons([icon("new", { folder: PICKED })]);
    expect(groupOf(l)).toEqual({ a: "Picked", new: "Ungrouped" });
    l.putIcons([icon("a", { folder: TEST6, label: "Changed" })]);
    l.redrawIcon({ id: "a", svg: SVG.replace("3h18", "4h18"), fingerprint: "2:2" });
    expect(groupOf(l).a).toBe("Picked");
  });

  it("a new icon of a style goes into the group of its base icon (user, 2026-12-30: “if possible to identify always … connect to the base icons”)", async () => {
    const l = await lib(tempFile());
    l.putIcons([icon("pair_1"), icon("pair_2")]);
    const picked = l.createGroup({ name: "Picked" }).id;
    l.moveToGroup({ ids: ["pair_1"], group: picked });
    l.putIcons([icon("pair_1~bold_geometric", { style: "bold_geometric" }), icon("pair_1~colored_wiggle", { style: "colored_wiggle" }), icon("pair_2~colored_wiggle"), icon("pair_9~colored_wiggle")]);
    expect(groupOf(l)).toEqual({ pair_1: "Picked", "pair_1~bold_geometric": "Picked", "pair_1~colored_wiggle": "Picked", pair_2: "Ungrouped", "pair_2~colored_wiggle": "Ungrouped", "pair_9~colored_wiggle": "Ungrouped" });
    expect(counts(l)).toEqual({ Ungrouped: 3, Picked: 3 });
  });

  it("only when it is new: one the user moved elsewhere stays there, also after a removal and its Undo", async () => {
    const l = await lib(tempFile()), bold = icon("pair_1~bold_geometric");
    l.putIcons([icon("pair_1")]);
    const picked = l.createGroup({ name: "Picked" }).id, food = l.createGroup({ name: "Food" }).id;
    l.moveToGroup({ ids: ["pair_1"], group: picked });
    l.putIcons([bold]);
    l.moveToGroup({ ids: [bold.id], group: food });
    l.putIcons([{ ...bold, label: "Changed" }]);
    expect(groupOf(l)[bold.id]).toBe("Food");
    l.moveToGroup({ ids: [bold.id], group: 0 });
    l.putIcons([{ ...bold, label: "Changed again" }]);
    l.removeIcons([bold.id]);
    l.putIcons([{ ...bold, groupId: 0 }]); // as an Undo gives it back
    expect(groupOf(l)[bold.id]).toBe("Ungrouped");
  });

  it("the base icon is found under another id of it too", async () => {
    const l = await lib(tempFile());
    l.putIcons([icon("pair_1")]);
    l.moveToGroup({ ids: ["pair_1"], group: l.createGroup({ name: "Picked" }).id });
    l.putAliases({ pair_other: "pair_1" });
    l.putIcons([icon("pair_other~colored_wiggle")]);
    expect(groupOf(l)["pair_other~colored_wiggle"]).toBe("Picked");
  });

  it("create, rename, move, delete: deleting a group moves its icons to Ungrouped and keeps them", async () => {
    const l = await lib(tempFile());
    l.putIcons([icon("a"), icon("b"), icon("c")]);
    const food = l.createGroup({ name: " Food " }).id;
    expect(l.moveToGroup({ ids: ["a", "b", "nope"], group: food }).moved).toBe(2);
    expect(groupOf(l)).toEqual({ a: "Food", b: "Food", c: "Ungrouped" });
    l.renameGroup({ id: food, name: "Meals" });
    expect(groupOf(l)).toEqual({ a: "Meals", b: "Meals", c: "Ungrouped" });
    expect(l.removeGroup({ id: food }).ids).toEqual(["a", "b"]);
    expect(groupOf(l)).toEqual({ a: "Ungrouped", b: "Ungrouped", c: "Ungrouped" });
    expect(l.listIcons()).toHaveLength(3);
    expect(counts(l)).toEqual({ Ungrouped: 3 });
  });

  it("refuses an empty name, a name in use and Ungrouped", async () => {
    const l = await lib(tempFile());
    const food = l.createGroup({ name: "Food" }).id;
    expect(() => l.createGroup({ name: "  " })).toThrow(/name/);
    expect(() => l.createGroup({ name: "food" })).toThrow(/already/);
    expect(() => l.createGroup({ name: "ungrouped" })).toThrow(/Ungrouped/);
    expect(() => l.renameGroup({ id: 999, name: "X" })).toThrow(/no such group/);
    expect(() => l.moveToGroup({ ids: ["a"], group: 999 })).toThrow(/no such group/);
    expect(l.moveToGroup({ ids: [], group: food })).toEqual({ moved: 0, seq: null });
  });

  it("every change is in the journal and can be reverted", async () => {
    const l = await lib(tempFile());
    l.putIcons([icon("a"), icon("b")]);
    const food = l.createGroup({ name: "Food" }).id;
    l.moveToGroup({ ids: ["a", "b"], group: food });
    l.renameGroup({ id: food, name: "Meals" });
    l.removeGroup({ id: food });
    const changes = (l.listChanges() as Array<{ seq: number; kind: string; op: string; name: string }>).filter((c) => c.kind.startsWith("group"));
    expect(changes.map((c) => [c.kind, c.op])).toEqual([["group", "removed"], ["group", "changed"], ["group-move", "changed"], ["group", "added"]]);
    l.revertChange(changes[0].seq);
    expect(groupOf(l)).toEqual({ a: "Meals", b: "Meals" });
    l.revertChange(changes[1].seq);
    expect(groupOf(l)).toEqual({ a: "Food", b: "Food" });
    l.revertChange(changes[2].seq);
    expect(groupOf(l)).toEqual({ a: "Ungrouped", b: "Ungrouped" });
  });

  it("a removal and a move are taken back, and done again, by their own line (Undo and Redo)", async () => {
    const l = await lib(tempFile());
    l.putIcons([icon("a"), icon("b"), icon("c")]);
    const food = l.createGroup({ name: "Food" }).id, drinks = l.createGroup({ name: "Drinks" }).id;
    l.moveToGroup({ ids: ["a"], group: food });
    const move = l.moveToGroup({ ids: ["a", "b"], group: drinks });
    expect(l.stepGroups({ seq: move.seq, back: true })).toEqual({ ids: ["a", "b"] });
    expect(groupOf(l)).toEqual({ a: "Food", b: "Ungrouped", c: "Ungrouped" }); // each where it was
    l.stepGroups({ seq: move.seq, back: false });
    expect(groupOf(l)).toEqual({ a: "Drinks", b: "Drinks", c: "Ungrouped" });
    const gone = l.removeGroup({ id: drinks });
    expect(l.stepGroups({ seq: gone.seq, back: true })).toEqual({ ids: ["a", "b"] });
    expect(groupOf(l)).toEqual({ a: "Drinks", b: "Drinks", c: "Ungrouped" });
    expect(idOf(l, "Drinks")).toBe(drinks); // the same group: a filter on it still means it
    l.stepGroups({ seq: gone.seq, back: false });
    expect(counts(l)).toEqual({ Ungrouped: 3, Food: 0 });
    expect(() => l.stepGroups({ seq: 99_999, back: true })).toThrow(/not in the journal/);
    const icons = (l.listChanges() as Array<{ seq: number; kind: string }>).find((c) => c.kind === "icon")!;
    expect(() => l.stepGroups({ seq: icons.seq, back: true })).toThrow(/not in the journal/); // only a line about groups
  });

  it("an icon taken out and brought back is in its group again", async () => {
    const l = await lib(tempFile());
    l.putIcons([icon("a")]);
    l.moveToGroup({ ids: ["a"], group: l.createGroup({ name: "Food" }).id });
    l.takeOut({ ids: ["a"] });
    l.restoreRemoved({ icons: ["a"] });
    expect(groupOf(l)).toEqual({ a: "Food" });
    expect(idOf(l, "Food")).toBeGreaterThan(0);
  });
});

describe("the helper's routes", () => {
  it("list, create, rename, move and remove groups", async () => {
    const file = tempFile(), l = await lib(file);
    l.putIcons([icon("a")]);
    shut(l);
    const post = async (url: string, body: unknown) => {
      const out: { status: number; body: any } = { status: 0, body: null };
      await handleLibrary({ method: "POST" }, {}, url, { readBody: async () => JSON.stringify(body), json: (_res: unknown, status: number, b: unknown) => { out.status = status; out.body = b; }, file });
      return out;
    };
    const made1 = await post("/library/groups/create", { name: "Food" });
    expect(made1.status).toBe(200);
    const id = made1.body.group.id;
    expect((await post("/library/groups/move", { ids: ["a"], group: id })).body.moved).toBe(1);
    expect((await post("/library/groups/rename", { id, name: "Meals" })).body.group.name).toBe("Meals");
    expect((await post("/library/groups/list", {})).body.groups.map((g: Group) => [g.name, g.count])).toEqual([["Ungrouped", 0], ["Meals", 1]]);
    expect((await post("/library/groups/create", { name: "meals" })).status).toBe(400);
    const gone = await post("/library/groups/remove", { id });
    expect(gone.body).toEqual({ ok: true, moved: 1, ids: ["a"], seq: expect.any(Number) });
    expect((await post("/library/groups/step", { seq: gone.body.seq, back: true })).body).toEqual({ ok: true, ids: ["a"] });
    expect((await post("/library/groups/list", {})).body.groups.map((g: Group) => [g.name, g.count])).toEqual([["Ungrouped", 0], ["Meals", 1]]);
    expect(existsSync(file)).toBe(true);
  });
});
