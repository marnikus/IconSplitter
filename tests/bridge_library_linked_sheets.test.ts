// @vitest-environment node
// bridge_library_linked_sheets.test.ts — sheets that live in the database only (schema 8, 2026-12-26,
// docs/current/sor/library-db-sheets.md; user: "convert all sheets to virtualized linked to icons sheets… the DB design should
// be optimal: icons with their metadata, sheet entities with their own metadata, and counting of icon usage"). A sheet's
// cells, words and counts are rows and columns that are always what its document says; an icon known under another id
// (the folder was opened from another place) is one icon.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { LIBRARY_SCHEMA, openLibrary } from "../tools/bridge/library/db.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const T1 = "2026-12-01T00:00:00.000Z";
const made: string[] = [], open: Array<{ close: () => void }> = [];
afterEach(() => { for (const l of open.splice(0)) l.close(); for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

type Lib = Record<string, (...a: unknown[]) => unknown>;
const tempFile = () => { const d = mkdtempSync(path.join(tmpdir(), "library-sheets-")); made.push(d); return path.join(d, "library.sqlite"); };
async function lib(file: string): Promise<Lib> {
  const got = await openLibrary(file);
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib as Lib;
}
const icon = (id: string) => ({ id, name: id, label: `The ${id}`, style: "", category: "ui", svg: SVG.replace("M3 3", `M${id.length} ${id.charCodeAt(0)}`), fingerprint: "10:100", version: 1, title: "", description: "", tags: [], sourceRoot: "lib", sourcePath: `ui/${id}.svg`, asset: { id } });
const board = (id: string, placedIds: string[], over: Record<string, unknown> = {}) => {
  const json = { id, templateId: "tpl", name: `Sheet ${id}`, title: "BREAKFAST", subtitle: "Editable", heroIconId: null, placedIds, lockedIds: [], countedIds: [], captionTexts: {}, created: T1, exportedAt: null, metadata: null, ...over };
  return { id, templateId: "tpl", name: json.name, folder: null, exportedAt: json.exportedAt, uploadName: null, json };
};
const sheetPackage = (id: string, icons: Record<string, string>) => ({ id, kind: "sheet", exportDir: `s/${id}/export`, stem: id, svg: SVG, epsBase64: "JSFQUw==", sheet: null, record: { v: 1, icons, timestamps: { committedAt: T1 } } });
const ask = (file: string, sql: string, ...args: string[]) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(sql).all(...args).map((r) => ({ ...r })); } finally { db.close(); } };
type Sheet = { id: string; json: Record<string, unknown> };
const sheetOf = (l: Lib, id: string) => (l.listArtboards() as Sheet[]).find((a) => a.id === id)!.json;

describe("a sheet in the database", () => {
  it("has its cells as rows and its words as columns, and they follow every save", async () => {
    const file = tempFile(), l = await lib(file);
    l.putArtboards({ items: [board("s1", ["a", "~empty:1", "b"], { heroIconId: "c", metadata: { title: "Food", description: "Icons of food", tags: ["bread", "milk"], state: "accepted" } })] });
    const cells = "SELECT cell, icon_id FROM artboard_cells WHERE artboard_id = 's1' ORDER BY cell";
    expect(ask(file, cells)).toEqual([{ cell: -1, icon_id: "c" }, { cell: 0, icon_id: "a" }, { cell: 2, icon_id: "b" }]);
    expect(ask(file, "SELECT title, subtitle, hero_icon_id, meta_title, meta_description, meta_tags, meta_state, created_at FROM artboards")).toEqual([
      { title: "BREAKFAST", subtitle: "Editable", hero_icon_id: "c", meta_title: "Food", meta_description: "Icons of food", meta_tags: '["bread","milk"]', meta_state: "accepted", created_at: T1 }]);
    l.putArtboards({ items: [board("s1", ["b", "b"], { title: "LUNCH" })] });
    expect(ask(file, cells)).toEqual([{ cell: 0, icon_id: "b" }, { cell: 1, icon_id: "b" }]);
    expect(ask(file, "SELECT title, meta_title FROM artboards")).toEqual([{ title: "LUNCH", meta_title: null }]);
    expect(l.artboardsWith("b")).toEqual(["s1"]);
    expect(l.artboardsWith("a")).toEqual([]);
    l.putArtboards({ items: [], remove: ["s1"] });
    expect(ask(file, "SELECT * FROM artboard_cells")).toEqual([]);
  });

  it("counts how often an icon is used: on sheets, on exported sheets, on finished files", async () => {
    const file = tempFile(), l = await lib(file);
    l.putIcons(["a", "b", "c"].map(icon));
    l.putArtboards({ items: [board("s1", ["a", "b"], { exportedAt: T1, countedIds: ["a", "b"] }), board("s2", ["a", "a"])] });
    l.putPackages({ items: [sheetPackage("s1", { a: "x", b: "y" })] });
    expect(ask(file, "SELECT icon_id, sheets, exported_sheets, finished_sheets FROM icon_counts ORDER BY icon_id")).toEqual([
      { icon_id: "a", sheets: 2, exported_sheets: 1, finished_sheets: 1 }, { icon_id: "b", sheets: 1, exported_sheets: 1, finished_sheets: 1 }, { icon_id: "c", sheets: 0, exported_sheets: 0, finished_sheets: 0 }]);
  });

  it("shows the stocks it went to: the badges and the upload history belong to the sheet's id", async () => {
    const file = tempFile(), l = await lib(file);
    l.putArtboards({ items: [board("s1", ["a"])] });
    l.putDocuments([
      { key: "iconSplitter.upload.rowBadges.v1", text: JSON.stringify({ v: 1, catalog: [], assigned: { s1: ["adobe-stock", "123rf"], i9: ["123rf"] } }) },
      { key: "iconSplitter.stockUpload.history.v1", text: JSON.stringify({ v: 1, history: { s1: { "123rf": { status: "uploaded", uploadedAt: T1 } } } }) },
    ]);
    expect(ask(file, "SELECT stock FROM item_badges WHERE item_id = 's1' ORDER BY stock")).toEqual([{ stock: "123rf" }, { stock: "adobe-stock" }]);
    expect(ask(file, "SELECT * FROM item_uploads")).toEqual([{ item_id: "s1", stock: "123rf", status: "uploaded", uploaded_at: T1 }]);
  });
});

describe("an icon known under another id", () => {
  it("is one icon: its sheets, its use and its finished files are linked to it", async () => {
    const file = tempFile(), l = await lib(file);
    l.putIcons([icon("a"), icon("b")]);
    l.putArtboards({ items: [board("s1", ["old_a", "b", "~empty:2"], { heroIconId: "old_a", lockedIds: ["old_a"], countedIds: ["old_a", "b"], captionTexts: { old_a: "Apple" }, lost: { old_a: { label: "A", at: T1 } }, exportedAt: T1 }), board("s2", ["b"])] });
    l.putPackages({ items: [sheetPackage("s1", { old_a: "x", b: "y" })] });
    const untouched = JSON.stringify(sheetOf(l, "s2"));
    expect(l.putAliases({ old_a: "a" })).toEqual({ aliases: 1, artboards: 1 });
    expect(sheetOf(l, "s1")).toMatchObject({ heroIconId: "a", placedIds: ["a", "b", "~empty:2"], lockedIds: ["a"], countedIds: ["a", "b"], captionTexts: { a: "Apple" }, lost: { a: { label: "A", at: T1 } }, title: "BREAKFAST" });
    expect(JSON.stringify(sheetOf(l, "s2"))).toBe(untouched);
    expect(l.artboardsWith("a")).toEqual(["s1"]);
    expect((l.listIcons() as Array<{ id: string; usedIn: string[] }>).map((i) => [i.id, i.usedIn])).toEqual([["a", ["s1"]], ["b", ["s1"]]]);
    expect(ask(file, "SELECT icon_id, state FROM package_links ORDER BY icon_id")).toEqual([{ icon_id: "a", state: "older" }, { icon_id: "b", state: "older" }]);
    expect(l.putAliases({ old_a: "a" })).toEqual({ aliases: 1, artboards: 0 }); // once more changes nothing
  });

  it("what comes later under the other id is linked too, and is no second icon", async () => {
    const file = tempFile(), l = await lib(file);
    l.putIcons([icon("a")]);
    l.putAliases({ old_a: "a" });
    l.putArtboards({ items: [board("s3", ["old_a"])] });
    l.putPackages({ items: [sheetPackage("s3", { old_a: "x" })] });
    l.putIcons([icon("old_a"), icon("n")]);
    expect(sheetOf(l, "s3").placedIds).toEqual(["a"]);
    expect(ask(file, "SELECT icon_id FROM package_icons")).toEqual([{ icon_id: "a" }]);
    expect((l.listIcons() as Array<{ id: string }>).map((i) => i.id)).toEqual(["a", "n"]);
  });

  it("an id that is an icon of the database itself is never another one's", async () => {
    const l = await lib(tempFile());
    l.putIcons([icon("a"), icon("b")]);
    expect(() => l.putAliases({ b: "a" })).toThrow(/b is an icon of its own/);
    expect(() => l.putAliases({ a: "a" })).toThrow();
  });
});

describe("a file of schema 7", () => {
  it("gains the rows and columns when it is opened; its sheets stay as they are", async () => {
    const file = tempFile(), first = await lib(file);
    first.putIcons([icon("a")]);
    first.putArtboards({ items: [board("s1", ["a", "~empty:1"], { heroIconId: "h" })] });
    first.putPackages({ items: [sheetPackage("s1", { a: "x" })] });
    const before = JSON.stringify([first.listArtboards(), first.fileLinks()]);
    open.splice(0).forEach((l) => l.close());
    const db = new DatabaseSync(file);
    // what schema 7 had: one table of (icon, artboard), and nothing of schema 8
    db.exec(`DROP VIEW artboard_overview; DROP VIEW icon_counts; DROP VIEW item_badges; DROP VIEW item_uploads; DROP VIEW artboard_icons;
      DROP TRIGGER artboard_added; DROP TRIGGER artboard_changed; DROP TRIGGER artboard_removed; DROP TRIGGER package_linked; DROP TRIGGER package_relinked; DROP TABLE artboard_cells; DROP TABLE icon_aliases;
      CREATE TABLE artboard_icons (icon_id TEXT NOT NULL, artboard_id TEXT NOT NULL, PRIMARY KEY (icon_id, artboard_id)) WITHOUT ROWID;
      CREATE INDEX artboard_icons_by_artboard ON artboard_icons (artboard_id); INSERT INTO artboard_icons VALUES ('a', 's1'), ('h', 's1');
      CREATE TRIGGER artboard_added AFTER INSERT ON artboards BEGIN INSERT OR IGNORE INTO artboard_icons VALUES ('wrong', NEW.id); END;
      CREATE TRIGGER artboard_removed AFTER DELETE ON artboards BEGIN DELETE FROM artboard_icons WHERE artboard_id = OLD.id; END;
      CREATE TRIGGER package_linked AFTER INSERT ON packages BEGIN INSERT OR IGNORE INTO package_icons VALUES (NEW.id, 'wrong', 1, '', ''); END;
      ALTER TABLE artboards DROP COLUMN meta_title; UPDATE meta SET value = '7' WHERE key = 'schema'`);
    db.close();
    const l = await lib(file);
    expect(LIBRARY_SCHEMA).toBeGreaterThanOrEqual(10);
    expect(JSON.stringify([l.listArtboards(), l.fileLinks()])).toBe(before);
    expect(ask(file, "SELECT cell, icon_id FROM artboard_cells ORDER BY cell")).toEqual([{ cell: -1, icon_id: "h" }, { cell: 0, icon_id: "a" }]);
    l.putArtboards({ items: [board("s2", ["a"])] });
    expect(l.artboardsWith("a")).toEqual(["s1", "s2"]);
    l.putPackages({ items: [sheetPackage("s2", { a: "x" })] });
    expect(ask(file, "SELECT icon_id FROM package_icons WHERE package_id = 's2'")).toEqual([{ icon_id: "a" }]);
    expect(ask(file, "SELECT id, title, icons, missing FROM artboard_overview ORDER BY id")).toEqual([{ id: "s1", title: "BREAKFAST", icons: 1, missing: 1 }, { id: "s2", title: "BREAKFAST", icons: 1, missing: 0 }]);
  });
});
