// @vitest-environment node
// bridge_library_icon_counts.test.ts — how many icons a sheet has, as a column of the database (schema 9, 2026-12-27,
// docs/current/sor/library-db-sheets.md; user: "wish keep this number in DB tables so I can sort in filters by this").
// `artboards.icon_count` is made by the database itself out of the document, `packages.icon_count` with the save.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { LIBRARY_SCHEMA, openLibrary } from "../tools/bridge/library/db.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const T1 = "2026-12-01T00:00:00.000Z";
type Lib = Record<string, (...a: unknown[]) => unknown>;
const made: string[] = [], open: Array<{ close: () => void }> = [];
const closeAll = () => { for (const l of open.splice(0)) l.close(); };
afterEach(() => { closeAll(); for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

const tempFile = () => { const d = mkdtempSync(path.join(tmpdir(), "library-counts-")); made.push(d); return path.join(d, "library.sqlite"); };
async function lib(file: string): Promise<Lib> {
  const got = await openLibrary(file);
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib as Lib;
}
const board = (id: string, placedIds: string[], over: Record<string, unknown> = {}) => {
  const json = { id, templateId: "tpl", name: `Sheet ${id}`, title: "", heroIconId: null, placedIds, exportedAt: null, metadata: null, ...over };
  return { id, templateId: "tpl", name: json.name, folder: null, exportedAt: null, uploadName: null, json };
};
const files = (id: string, kind: "sheet" | "icon", sheet: unknown) => ({ id, kind, exportDir: `s/${id}/export`, stem: id, svg: SVG, epsBase64: "JSFQUw==", sheet, record: { v: 1, timestamps: { committedAt: T1 } } });
const sheetOf = (...names: (string | null)[]) => ({ iconOrder: "cells", icons: names.map((n) => (n === null ? null : { name: n, id: n })) });
const ask = (file: string, sql: string) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(sql).all().map((r) => ({ ...r })); } finally { db.close(); } };
const write = (file: string, sql: string) => { const db = new DatabaseSync(file); try { db.exec(sql); } finally { db.close(); } };
const counts = (file: string, table: "artboards" | "packages") => Object.fromEntries(ask(file, `SELECT id, icon_count FROM ${table} ORDER BY id`).map((r) => [r.id, r.icon_count]));

describe("an artboard's number of icons", () => {
  it("is in its row after every save: empty cells and the banner's icon do not count", async () => {
    const file = tempFile(), l = await lib(file);
    l.putArtboards({ items: [board("s1", ["a", "~empty:1", "b"], { heroIconId: "c" }), board("s2", []), board("s3", ["a", "b", "c", "d"])] });
    expect(counts(file, "artboards")).toEqual({ s1: 2, s2: 0, s3: 4 });
    l.putArtboards({ items: [board("s1", ["a", "x", "b"]), board("s2", [], { title: "Only words changed" })] });
    expect(counts(file, "artboards")).toEqual({ s1: 3, s2: 0, s3: 4 });
    expect(ask(file, "SELECT count(*) AS n FROM artboards a JOIN artboard_overview o ON o.id = a.id WHERE o.icons <> a.icon_count")).toEqual([{ n: 0 }]);
    expect(ask(file, "SELECT id FROM artboards ORDER BY icon_count DESC").map((r) => r.id)).toEqual(["s3", "s1", "s2"]);
  });

  it("adds nothing to the history of changes, and the document stays as it was saved", async () => {
    const file = tempFile(), l = await lib(file), one = board("s1", ["a", "b"]);
    l.putArtboards({ items: [one] });
    l.putArtboards({ items: [one] });
    expect(ask(file, "SELECT count(*) AS n FROM changes")).toEqual([{ n: 1 }]);
    expect((l.listArtboards() as Array<{ json: unknown }>)[0].json).toEqual(one.json);
  });
});

describe("the number of icons of finished files", () => {
  it("a sheet: what its sheet.json lists; a single icon: 1; a sheet without its sheet.json: not known", async () => {
    const file = tempFile(), l = await lib(file);
    l.putPackages({ items: [files("s1", "sheet", sheetOf("a", null, "b", null, "c")), files("i1", "icon", null), files("s2", "sheet", null)] });
    expect(counts(file, "packages")).toEqual({ s1: 3, i1: 1, s2: null });
    l.putPackages({ items: [files("s1", "sheet", sheetOf("a", "b"))] });
    expect(counts(file, "packages")).toMatchObject({ s1: 2 });
  });
});

describe("a database from before", () => {
  it("gets the numbers for all it has when it is opened; nothing else is changed", async () => {
    const file = tempFile(), l = await lib(file);
    l.putArtboards({ items: [board("s1", ["a", "b"]), board("s2", ["a", "~empty:1", "c", "d"])] });
    l.putPackages({ items: [files("s1", "sheet", sheetOf("a", null, "b")), files("i1", "icon", null), files("s2", "sheet", null)] });
    closeAll();
    write(file, `DROP TRIGGER artboard_count_added; DROP TRIGGER artboard_count_changed; DROP INDEX artboards_by_count; DROP INDEX packages_by_count;
      ALTER TABLE artboards DROP COLUMN icon_count; ALTER TABLE packages DROP COLUMN icon_count; UPDATE meta SET value = '8' WHERE key = 'schema';`);
    const rest = () => ask(file, "SELECT id, json, updated_at FROM artboards UNION ALL SELECT id, record_json || svg || eps_b64, updated_at FROM packages UNION ALL SELECT kind, id, at FROM changes");
    const before = rest();
    const again = await lib(file);
    expect(LIBRARY_SCHEMA).toBeGreaterThanOrEqual(10);
    expect((again.status() as { schema: number }).schema).toBe(LIBRARY_SCHEMA);
    expect(counts(file, "artboards")).toEqual({ s1: 2, s2: 3 });
    expect(counts(file, "packages")).toEqual({ s1: 2, i1: 1, s2: null });
    expect(rest()).toEqual(before);
    again.putArtboards({ items: [board("s1", ["a"])] });
    expect(counts(file, "artboards")).toEqual({ s1: 1, s2: 3 });
  });
});
