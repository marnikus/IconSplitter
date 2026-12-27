// @vitest-environment node
// bridge_library_packages.test.ts — exported packages in the library database
// (2026-12-18, stage 3 of docs/current/sor/library-db.md; user: "as an artboard
// was approved and exported it is saved in the DB as well… do not store images…
// keep only SVG and EPS because they are small"). A package = one exported
// item: its export record (settings, metadata, upload name), its SVG code and
// its EPS file. No JPG / PNG is ever kept. Like every write it is journaled and
// can be reverted.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary } from "../tools/bridge/library/db.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const EPS = Buffer.from("%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 10 10\n").toString("base64");
const made: string[] = [];
const open: Array<{ close: () => void }> = [];
afterEach(() => {
  for (const lib of open.splice(0)) lib.close();
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});
async function lib() {
  const d = mkdtempSync(path.join(tmpdir(), "packages-"));
  made.push(d);
  const got = await openLibrary(path.join(d, "library.sqlite"));
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib;
}
const pkg = (id: string, over: Record<string, unknown> = {}) => ({
  id, kind: "icon", exportDir: `day/${id}/export`, stem: `${id}_stock`, record: { v: 1, pair: { id }, metadata: { title: `${id} icon` } },
  svg: SVG, epsBase64: EPS, sheet: null, ...over,
});

/** Undo of a Remove whose file is not in the folder (2026-12-26, docs/current/sor/remove-without-file.md). */
describe("what was removed last comes back by its id", () => {
  const icon = (id: string, label: string) => ({ id, name: id, label, svg: SVG, version: 1, fingerprint: "1:1", tags: [] });
  it("icons and packages as they were; nothing for what is there, was put again, or was never there", async () => {
    const l = await lib();
    l.putIcons([icon("cat", "Cat"), icon("dog", "Dog"), icon("cow", "Cow")]);
    l.putPackages({ items: [pkg("cat"), pkg("dog")] });
    l.removeIcons(["cat", "dog"]);
    l.putPackages({ remove: ["cat", "dog"] });
    l.putIcons([icon("dog", "New dog")]);
    expect(l.restoreRemoved({ icons: ["cat", "dog", "cow", "nope"], packages: ["cat"] })).toEqual({ icons: ["cat"], packages: ["cat"], artboards: [] });
    expect(l.listIcons().map((i: { label: string }) => i.label).sort()).toEqual(["Cat", "Cow", "New dog"]);
    expect(l.packageFiles("cat")).toEqual({ svg: SVG, epsBase64: EPS });
    expect(l.packageFiles("dog")).toBeNull();
    expect(l.restoreRemoved({ icons: ["cat"], packages: ["cat"] })).toEqual({ icons: [], packages: [], artboards: [] });
  });
});

describe("packages in the library database", () => {
  it("keeps a package's record, SVG and EPS; lists it without the files; answers the files on request", async () => {
    const l = await lib();
    expect(l.putPackages({ items: [pkg("apple"), pkg("sheet-1", { kind: "sheet", sheet: { icons: ["apple"] }, epsBase64: null })] })).toBe(2);
    const list = l.listPackages();
    expect(list.map((p: { id: string }) => p.id)).toEqual(["apple", "sheet-1"]);
    expect(list[0]).toMatchObject({ id: "apple", kind: "icon", exportDir: "day/apple/export", stem: "apple_stock", record: { pair: { id: "apple" } }, svgBytes: SVG.length, epsBytes: 49, sheet: null });
    expect(list[0].svg).toBeUndefined();
    expect(list[1]).toMatchObject({ kind: "sheet", epsBytes: 0, sheet: { icons: ["apple"] } });
    expect(l.packageFiles("apple")).toEqual({ svg: SVG, epsBase64: EPS });
    expect(l.packageFiles("nope")).toBeNull();
    expect(l.status().counts.packages).toBe(2);
  });

  it("refuses a package without a record or SVG, and anything that looks like an image", async () => {
    const l = await lib();
    expect(() => l.putPackages({ items: [pkg("x", { svg: "" })] })).toThrow(/SVG/);
    expect(() => l.putPackages({ items: [pkg("y", { record: null })] })).toThrow(/record/);
    expect(() => l.putPackages({ items: [{ ...pkg("z"), jpgBase64: "AAAA" }] })).toThrow(/image/i);
    expect(l.listPackages()).toEqual([]);
  });

  it("a changed record (new metadata) replaces the row; reverting brings the earlier one back; a removal can be reverted too", async () => {
    const l = await lib();
    l.putPackages({ items: [pkg("apple")] });
    l.putPackages({ items: [pkg("apple", { record: { v: 1, pair: { id: "apple" }, metadata: { title: "Red apple" } } })] });
    expect(l.listPackages()[0].record.metadata.title).toBe("Red apple");
    l.revertChange(l.listChanges()[0].seq);
    expect(l.listPackages()[0].record.metadata.title).toBe("apple icon");
    l.putPackages({ items: [], remove: ["apple"] });
    expect(l.listPackages()).toEqual([]);
    const last = l.listChanges()[0];
    expect(last).toMatchObject({ kind: "package", id: "apple", op: "removed" });
    l.revertChange(last.seq);
    expect(l.packageFiles("apple")).toEqual({ svg: SVG, epsBase64: EPS });
  });
});
