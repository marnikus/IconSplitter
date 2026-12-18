// @vitest-environment node
// bridge_library_db2.test.ts — what the SVG builder needs to WORK from the
// library database (2026-12-18, stage 2 of docs/current/sor/library-db.md):
//  - an icon comes back as the builder knew it (its whole asset document) with
//    its usage (which exported artboard, when);
//  - the similarity index of every icon in one answer;
//  - an exported artboard's icons count as used the moment the artboard is
//    saved — no separate usage write;
//  - a database file made by stage 1 (schema 1) opens and gains the new column.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary, LIBRARY_SCHEMA } from "../tools/bridge/library/db.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const made: string[] = [];
const open: Array<{ close: () => void }> = [];
afterEach(() => {
  for (const lib of open.splice(0)) lib.close();
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tempFile = () => { const d = mkdtempSync(path.join(tmpdir(), "library2-")); made.push(d); return path.join(d, "library.sqlite"); };
async function lib(file = tempFile()) {
  const got = await openLibrary(file);
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib;
}
const icon = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: `${id}_AI`, label: id, style: "base", category: "ui", svg: SVG, fingerprint: "10:100", version: 1, title: "", description: "", tags: [],
  pair: null, exportRecord: null, index: null, usage: [], sourceRoot: "lib", sourcePath: `ui/${id}_AI.svg`, approvedAt: "2026-12-18T10:00:00.000Z",
  asset: { id, base: id, suffix: "", label: id, svgPath: `ui/${id}_AI.svg` }, ...over,
});
const board = (id: string, exportedAt: string | null, json: Record<string, unknown>) => ({ id, templateId: "tpl-1", name: id, folder: null, exportedAt, uploadName: null, json: { id, ...json } });

describe("the library database — what the builder reads", () => {
  it("lists an icon with its asset document and its usage in time order", async () => {
    const l = await lib();
    l.putIcons([icon("apple", { usage: [{ artboardId: "art-2", at: "2026-12-02T00:00:00.000Z" }, { artboardId: "art-1", at: "2026-12-01T00:00:00.000Z" }] })]);
    const [row] = l.listIcons();
    expect(row.asset).toEqual({ id: "apple", base: "apple", suffix: "", label: "apple", svgPath: "ui/apple_AI.svg" });
    expect(row.usage).toEqual([{ artboardId: "art-1", at: "2026-12-01T00:00:00.000Z" }, { artboardId: "art-2", at: "2026-12-02T00:00:00.000Z" }]);
    expect(row.usedIn).toEqual(["art-1", "art-2"]);
  });

  it("answers every icon's similarity index at once, leaving out icons that have none", async () => {
    const l = await lib();
    l.putIcons([icon("apple", { index: { v: 1, id: "apple" } }), icon("bread")]);
    expect(l.iconIndexes()).toEqual({ apple: { v: 1, id: "apple" } });
  });

  it("an exported artboard's icons are used; not exported, changed or removed, they are not", async () => {
    const l = await lib();
    l.putIcons([icon("apple"), icon("bread"), icon("cake")]);
    l.putArtboards({ items: [board("art-1", "2026-12-05T00:00:00.000Z", { placedIds: ["apple", "~empty:0", "bread"] }), board("art-2", null, { placedIds: ["cake"] })] });
    const used = () => Object.fromEntries(l.listIcons().map((i: { id: string; usedIn: string[] }) => [i.id, i.usedIn]));
    expect(used()).toEqual({ apple: ["art-1"], bread: ["art-1"], cake: [] });
    l.putArtboards({ items: [board("art-1", "2026-12-06T00:00:00.000Z", { placedIds: ["apple"] }), board("art-2", "2026-12-06T00:00:00.000Z", { placedIds: ["cake"] })] });
    expect(used()).toEqual({ apple: ["art-1"], bread: [], cake: ["art-2"] });
    l.putArtboards({ items: [], remove: ["art-2"] });
    expect(used().cake).toEqual(["art-2"]); // an export that happened stays counted when its artboard is removed from the list
  });

  it("opens a stage-1 file and brings it up to the current schema without losing its icons", async () => {
    const file = tempFile();
    mkdirSync(path.dirname(file), { recursive: true });
    const sqlite = await import("node:sqlite");
    const old = new sqlite.DatabaseSync(file);
    old.exec(`CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE icons (id TEXT PRIMARY KEY, name TEXT NOT NULL, label TEXT NOT NULL, style TEXT NOT NULL, category TEXT NOT NULL,
        svg TEXT NOT NULL, fingerprint TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, tags TEXT NOT NULL,
        pair_json TEXT, export_json TEXT, index_json TEXT, source_root TEXT NOT NULL, source_path TEXT NOT NULL, approved_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      INSERT INTO meta VALUES ('schema', '1');
      INSERT INTO icons VALUES ('old', 'old_AI', 'Old', 'base', 'ui', '${SVG}', '1:1', 1, '', '', '[]', NULL, NULL, NULL, 'lib', 'ui/old_AI.svg', 't', 't');`);
    old.close();
    const l = await lib(file);
    expect(l.status().schema).toBe(LIBRARY_SCHEMA);
    expect(LIBRARY_SCHEMA).toBeGreaterThanOrEqual(2);
    expect(l.listIcons()[0]).toMatchObject({ id: "old", asset: null });
    l.putIcons([icon("apple")]);
    expect(l.listIcons().map((i: { id: string }) => i.id).sort()).toEqual(["apple", "old"]);
  });
});
