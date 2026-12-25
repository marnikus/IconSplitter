// @vitest-environment node
// bridge_library_db.test.ts — the helper-owned library database (2026-12-18,
// tools/bridge/library/db.mjs + routes.mjs; docs/current/sor/library-db.md).
// User: "start saving all in one place — SVG, metadata, usage — in an SQLite
// database… connecting to folders sometimes loses the places it was saved; keep
// the folder method, add the database as a second option". One SQLite file on
// the user's disk, opened by the local helper: no browser folder permission,
// nothing lost with the browser's storage. Real SQLite here (node:sqlite), a
// temp file per test.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary, LIBRARY_SCHEMA } from "../tools/bridge/library/db.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { handleLibrary } from "../tools/bridge/library/routes.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const made: string[] = [];
const open: Array<{ close: () => void }> = [];
afterEach(() => {
  for (const lib of open.splice(0)) lib.close();
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tempFile = () => { const d = mkdtempSync(path.join(tmpdir(), "library-")); made.push(d); return path.join(d, "sub", "library.sqlite"); };
async function lib(file = tempFile()) {
  const got = await openLibrary(file);
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib;
}
const icon = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: `${id}_AI`, label: id, style: "", category: "ui", svg: SVG, fingerprint: "10:100", version: 1,
  title: `${id} icon`, description: "A square.", tags: ["square", "shape"], pair: { id, review: "approved" }, exportRecord: null, index: null,
  usage: [], sourceRoot: "lib", sourcePath: `ui/${id}_AI.svg`, approvedAt: "2026-12-18T10:00:00.000Z", ...over,
});

describe("the library database", () => {
  it("makes its folder and file, and says what it holds", async () => {
    const file = tempFile();
    const l = await lib(file);
    expect(l.status()).toEqual({ path: file, schema: LIBRARY_SCHEMA, counts: { icons: 0, templates: 0, artboards: 0, usage: 0, packages: 0, settings: 0 } });
  });

  it("keeps an approved icon whole — its SVG, its metadata, its documents, its usage — and lists it without the heavy parts", async () => {
    const l = await lib();
    expect(l.putIcons([icon("apple", { usage: [{ artboardId: "art-1", at: "2026-12-01T00:00:00.000Z" }] }), icon("bread")])).toBe(2);
    const list = l.listIcons();
    expect(list.map((i: { id: string }) => i.id)).toEqual(["apple", "bread"]);
    expect(list[0]).toMatchObject({ id: "apple", title: "apple icon", tags: ["square", "shape"], sourcePath: "ui/apple_AI.svg", svgBytes: SVG.length, usedIn: ["art-1"] });
    expect(list[0].svg).toBeUndefined();
    expect(l.iconSvgs(["bread", "nope"])).toEqual({ bread: SVG });
    expect(l.iconDocs("apple")).toEqual({ pair: { id: "apple", review: "approved" }, exportRecord: null, index: null });
    expect(l.status().counts).toMatchObject({ icons: 2, usage: 1 });
  });

  it("says briefly which icons it has, for the note on Generate SVG's rows", async () => {
    const l = await lib();
    l.putIcons([icon("apple", { version: 4, fingerprint: "88:1798" }), icon("bread")]);
    const got = l.savedIcons();
    expect(Object.keys(got)).toEqual(["apple", "bread"]);
    expect(got.apple.slice(0, 2)).toEqual([4, "88:1798"]);
    expect(Number.isNaN(Date.parse(got.apple[2]))).toBe(false);
    l.removeIcons(["bread"]);
    expect(Object.keys(l.savedIcons())).toEqual(["apple"]);
    l.putIcons([icon("cake")]);
    expect(Object.keys(l.savedIcons(["cake", "bread", 7]))).toEqual(["cake"]); // only the asked ones (2026-12-25)
    expect(l.savedIcons([])).toEqual({});
  });

  it("a second save of the same icon replaces it (a newer approved version), and survives closing the file", async () => {
    const file = tempFile();
    const first = await lib(file);
    first.putIcons([icon("apple")]);
    first.putIcons([icon("apple", { svg: SVG.replace("M3 3", "M4 4"), version: 2, title: "Apple, redrawn" })]);
    first.close();
    open.length = 0;
    const again = await lib(file);
    expect(again.listIcons()).toHaveLength(1);
    expect(again.listIcons()[0]).toMatchObject({ version: 2, title: "Apple, redrawn" });
    expect(again.iconSvgs(["apple"]).apple).toContain("M4 4");
  });

  it("keeps templates and artboards as their whole JSON, replaces on save, removes on request", async () => {
    const l = await lib();
    l.putTemplates({ items: [{ id: "tpl-1", name: "Plain", folder: null, json: { id: "tpl-1", config: { grid: { columns: 4 } } } }] });
    l.putArtboards({ items: [
      { id: "art-1", templateId: "tpl-1", name: "Sheet 1", folder: null, exportedAt: null, uploadName: null, json: { id: "art-1", placedIds: ["apple"] } },
      { id: "art-2", templateId: "tpl-1", name: "Sheet 2", folder: null, exportedAt: "2026-12-10T00:00:00.000Z", uploadName: "sheet-two", json: { id: "art-2" } },
    ] });
    expect(l.listTemplates()).toEqual([{ id: "tpl-1", name: "Plain", folder: null, json: { id: "tpl-1", config: { grid: { columns: 4 } } } }]);
    expect(l.listArtboards().map((a: { id: string; exportedAt: string | null }) => [a.id, a.exportedAt])).toEqual([["art-1", null], ["art-2", "2026-12-10T00:00:00.000Z"]]);
    l.putArtboards({ items: [], remove: ["art-1"] });
    expect(l.listArtboards().map((a: { id: string }) => a.id)).toEqual(["art-2"]);
  });

  it("refuses what is not an icon instead of storing it", async () => {
    const l = await lib();
    expect(() => l.putIcons([icon("x", { svg: "not an svg" })])).toThrow(/SVG/);
    expect(() => l.putIcons([{ ...icon("y"), id: "" }])).toThrow(/id/);
    expect(l.status().counts.icons).toBe(0); // all or nothing
  });
});

describe("the helper's /library routes", () => {
  const call = async (file: string, method: string, url: string, body?: unknown) => {
    let out: { status: number; body: Record<string, unknown> } = { status: 0, body: {} };
    const json = (_res: unknown, status: number, value: Record<string, unknown>) => { out = { status, body: value }; return 0; };
    const readBody = async () => (body === undefined ? "" : JSON.stringify(body));
    await handleLibrary({ method }, {}, url, { readBody, json, file });
    return out;
  };

  it("status, put and list work through HTTP shapes; bad input is a 400 with a reason", async () => {
    const file = tempFile();
    expect((await call(file, "GET", "/library/status")).body).toMatchObject({ ok: true, available: true, path: file });
    expect(await call(file, "POST", "/library/icons/put", { icons: [icon("apple")] })).toEqual({ status: 200, body: { ok: true, saved: 1 } });
    const list = await call(file, "POST", "/library/icons/list", {});
    expect((list.body.icons as Array<{ id: string }>).map((i) => i.id)).toEqual(["apple"]);
    expect((await call(file, "POST", "/library/icons/svg", { ids: ["apple"] })).body).toEqual({ ok: true, svgs: { apple: SVG } });
    const bad = await call(file, "POST", "/library/icons/put", { icons: [{ id: "z" }] });
    expect(bad.status).toBe(400);
    expect(String(bad.body.reason)).toMatch(/SVG/);
    expect((await call(file, "POST", "/library/nope", {})).status).toBe(404);
    const { closeLibraries } = await import("../tools/bridge/library/routes.mjs" as string);
    closeLibraries();
  });
});
