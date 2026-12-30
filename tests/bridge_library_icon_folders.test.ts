// @vitest-environment node
// bridge_library_icon_folders.test.ts — the folder an icon was taken from, kept as a label (schema 10, 2026-12-28,
// docs/current/sor/library-db-folder-label.md; user: "keep it as label from the folder it was taken and added to the DB. In
// DB mode it does not use any folder any more"). The label is a word in the database: no folder is opened to make it.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { LIBRARY_SCHEMA, openLibrary } from "../tools/bridge/library/db.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
/** Folders that are not on this disk: whatever is answered about them did not come from them. */
const PICKED = "Q:\\no such drive\\batch_7\\Picked", TEST6 = "Q:\\no such drive\\test_6";
type Lib = Record<string, (...a: unknown[]) => unknown> & { files: { useRoot: (r: string) => void; save: (r: string, l: unknown[], stopped: () => boolean) => Promise<void>; markGone: (r: string, p: string[]) => void } };
const made: string[] = [], open: Array<{ close: () => void }> = [];
const closeAll = () => { for (const l of open.splice(0)) l.close(); };
afterEach(() => { closeAll(); for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

const tempFile = () => { const d = mkdtempSync(path.join(tmpdir(), "library-folders-")); made.push(d); return path.join(d, "library.sqlite"); };
async function lib(file: string): Promise<Lib> {
  const got = await openLibrary(file);
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib as Lib;
}
const icon = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: id, label: `Icon ${id}`, style: "base", category: "asset 1", svg: SVG, fingerprint: "1:1", version: 1, title: "", description: "", tags: [],
  pair: null, exportRecord: null, index: null, usage: [], sourceRoot: "a + b", sourcePath: `2026-11/${id}/${id}.svg`, approvedAt: "2026-12-01T00:00:00.000Z",
  asset: { id, metaPath: `2026-11/${id}/${id}.svg.json` }, ...over,
});
/** The list of JSON files the helper keeps of a folder (files.mjs). */
async function keepsList(l: Lib, root: string, paths: string[]) {
  l.files.useRoot(root);
  await l.files.save(root, paths.map((p) => ({ path: p, text: "{}", size: 2, mtime: 1 })), () => false);
}
const ask = (file: string, sql: string) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(sql).all().map((r) => ({ ...r })); } finally { db.close(); } };
const write = (file: string, sql: string) => { const db = new DatabaseSync(file); try { db.exec(sql); } finally { db.close(); } };
const labels = (l: Lib) => Object.fromEntries((l.listIcons() as Array<{ id: string; folder: string }>).map((i) => [i.id, i.folder]));

describe("the folder of an icon that is saved", () => {
  it("is what the app says, without the app's own output folder in it", async () => {
    const l = await lib(tempFile());
    l.putIcons([icon("a", { folder: `${TEST6}\\_split_output` }), icon("b", { folder: `${PICKED}\\` }), icon("c", { folder: "/home/me/icons/_split_output/" })]);
    expect(labels(l)).toEqual({ a: TEST6, b: PICKED, c: "/home/me/icons" });
  });

  it("the app knows only its name: the kept lists say which folder it is; else the name", async () => {
    const l = await lib(tempFile());
    await keepsList(l, `${TEST6}\\_split_output`, ["2026-11/a/a.svg.json", "2026-11/both/both.svg.json"]);
    await keepsList(l, PICKED, ["_split_output/2026-11/b/b.svg.json", "2026-11/both/both.svg.json"]);
    l.putIcons([icon("a", { folder: "_split_output" }), icon("b"), icon("both", { folder: "Picked" }), icon("c", { folder: "Somewhere" }), icon("d", { folder: "_split_output" })]);
    expect(labels(l)).toEqual({ a: TEST6, b: PICKED, both: PICKED, c: "Somewhere", d: "" });
  });

  it("stays with a new drawing and with a save that says nothing; another folder is noted", async () => {
    const file = tempFile(), l = await lib(file);
    l.putIcons([icon("a", { folder: TEST6 })]);
    l.redrawIcon({ id: "a", svg: SVG.replace("3h18", "4h18"), fingerprint: "2:2" });
    expect(labels(l)).toEqual({ a: TEST6 });
    l.putIcons([icon("a", { label: "Other word" })]);
    expect(labels(l)).toEqual({ a: TEST6 });
    l.putIcons([icon("a", { label: "Other word", folder: PICKED })]);
    expect(labels(l)).toEqual({ a: PICKED });
    expect(ask(file, "SELECT folder FROM icons")).toEqual([{ folder: PICKED }]);
  });

  it("comes back with an icon that was removed", async () => {
    const l = await lib(tempFile());
    l.putIcons([icon("a", { folder: TEST6 })]);
    l.removeIcons(["a"]);
    l.restoreRemoved({ icons: ["a"] });
    expect(labels(l)).toEqual({ a: TEST6 });
  });
});

describe("a database from before", () => {
  it("gets the labels out of the kept lists, also of files that are gone; nothing else is changed", async () => {
    const file = tempFile(), l = await lib(file);
    l.putIcons([icon("a"), icon("b"), icon("c")]);
    await keepsList(l, TEST6, ["_split_output/2026-11/a/a.svg.json"]);
    await keepsList(l, PICKED, ["2026-11/b/b.svg.json"]);
    l.files.markGone(PICKED, ["2026-11/b/b.svg.json"]);
    closeAll();
    write(file, "ALTER TABLE icons DROP COLUMN folder; UPDATE icon_rows SET json = replace(json, '\"folder\":\"\",', ''); UPDATE meta SET value = '9' WHERE key = 'schema';");
    expect(String(ask(file, "SELECT json FROM icon_rows WHERE id = 'a'")[0].json)).not.toContain("folder");
    const rest = () => ask(file, "SELECT id, svg, asset_json, updated_at FROM icons UNION ALL SELECT kind, id, at, '' FROM changes");
    const before = rest();
    const again = await lib(file);
    expect(LIBRARY_SCHEMA).toBeGreaterThanOrEqual(10);
    expect((again.status() as { schema: number }).schema).toBe(LIBRARY_SCHEMA);
    expect(labels(again)).toEqual({ a: TEST6, b: PICKED, c: "" });
    expect(rest()).toEqual(before);
  });

  it("an icon without a label is looked for again at the next opening", async () => {
    const file = tempFile(), l = await lib(file);
    l.putIcons([icon("a"), icon("b", { folder: "By hand" })]);
    expect(labels(l)).toEqual({ a: "", b: "By hand" });
    await keepsList(l, TEST6, ["2026-11/a/a.svg.json", "2026-11/b/b.svg.json"]);
    closeAll();
    expect(labels(await lib(file))).toEqual({ a: TEST6, b: "By hand" });
  });
});
