// @vitest-environment node
// bridge_library_leaving.test.ts — what leaves the database with a declined icon, and comes back with it (2026-12-28,
// tools/bridge/library/leaving.mjs, docs/current/sor/library-icon-leaves.md; user: "if I remove an icon or decline it, the
// single artboard that includes only this icon should be removed from the DB as well. If a sheet contains only removed and
// declined icons it should be removed also. [Else] this incomplete sheet is no longer valid and waits").
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary } from "../tools/bridge/library/db.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { JOURNAL_KEEP } from "../tools/bridge/library/journal.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h9"/></svg>';
const sha = createHash("sha256").update(SVG).digest("hex"), drawing = sha.slice(0, 16), MADE = "2026-12-25T10:00:00.000Z";
const icon = (id: string) => ({ id, name: id, label: `The ${id}`, svg: SVG, version: 1, fingerprint: "1:1", tags: [], sourcePath: `icons/${id}/${id}.svg` });
const files = (id: string) => ({ id, kind: "icon", exportDir: `icons/${id}/export`, stem: `Nice_${id}`, svg: SVG, epsBase64: "AAAA", sheet: null,
  record: { v: 1, pair: { id }, source: { version: 1, fingerprint: `sha256:${sha}` }, metadata: { title: `Text of ${id}` }, timestamps: { committedAt: MADE } } });
const sheetFiles = (id: string, icons: string[]) => ({ ...files(id), kind: "sheet", stem: `Sheet_${id}`,
  record: { v: 1, pair: { id }, source: { fingerprint: "x" }, timestamps: { committedAt: MADE }, icons: Object.fromEntries(icons.map((i) => [i, drawing])) } });
const board = (id: string, placedIds: string[], over: object = {}) => ({ id, templateId: "tpl", name: `Board ${id}`, folder: null, exportedAt: MADE, uploadName: null, json: { id, name: `Board ${id}`, title: `Title ${id}`, templateId: "tpl", placedIds, lockedIds: [], countedIds: placedIds, heroIconId: null, ...over } });

let dir: string, l: any;
beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "leaving-"));
  const got = await openLibrary(path.join(dir, "library.sqlite"));
  l = got.lib;
  l.putIcons(["a", "b", "c", "d"].map(icon));
  l.putTemplates({ items: [{ id: "tpl", name: "T", folder: null, json: { id: "tpl" } }] });
});
afterEach(() => { l.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });
const boards = (): string[] => l.listArtboards().map((a: { id: string }) => a.id);
const packages = (): string[] => Object.keys(l.savedPackages()).sort();

describe("an icon that is declined takes along what shows only it", () => {
  it("its own finished files; a sheet that has no other icon left, with its files; another sheet stays and waits", () => {
    l.putArtboards({ items: [board("only", ["a", "~empty:0", "a"]), board("two", ["a", "b"]), board("other", ["b", "c"])] });
    l.putPackages({ items: [files("a"), files("b"), sheetFiles("only", ["a"]), sheetFiles("two", ["a", "b"]), sheetFiles("other", ["b", "c"])] });
    expect(l.takeOut({ ids: ["a"], declined: ["a"] })).toEqual({
      removed: 1, packages: ["a", "only"], artboards: [{ id: "only", name: "Board only" }], waiting: [{ id: "two", name: "Board two" }],
    });
    expect([boards(), packages()]).toEqual([["two", "other"], ["b", "other", "two"]]);
    // the last of the other sheet's icons goes too: now nothing is left on it
    expect(l.takeOut({ ids: ["b"], declined: ["b"] })).toMatchObject({ packages: ["b", "two"], artboards: [{ id: "two", name: "Board two" }], waiting: [{ id: "other", name: "Board other" }] });
    expect([boards(), packages()]).toEqual([["other"], ["other"]]);
  });

  it("several at once are one step: a sheet of just these goes, and is named once", () => {
    l.putArtboards({ items: [board("s", ["a", "b"]), board("t", ["a", "b", "c"])] });
    expect(l.takeOut({ ids: ["a", "b"], declined: ["a", "b"] })).toEqual({ removed: 2, packages: [], artboards: [{ id: "s", name: "Board s" }], waiting: [{ id: "t", name: "Board t" }] });
  });

  it("“needs review” takes the same along (2027-01-01): its own files, and a sheet with no icon left, whatever took each of them out", () => {
    l.putArtboards({ items: [board("s", ["a", "b"]), board("lone", ["a"])] });
    l.putPackages({ items: [files("a"), files("b"), sheetFiles("s", ["a", "b"]), sheetFiles("lone", ["a"])] });
    const was = l.listArtboards();
    expect(l.takeOut({ ids: ["a"] })).toEqual({ removed: 1, packages: ["a", "lone"], artboards: [{ id: "lone", name: "Board lone" }], waiting: [{ id: "s", name: "Board s" }] });
    expect(l.takeOut({ ids: ["b"], declined: ["b"] })).toMatchObject({ packages: ["b", "s"], artboards: [{ id: "s", name: "Board s" }], waiting: [] });
    expect([boards(), packages()]).toEqual([[], []]);
    // approved again: all of it is back, as it was
    l.restoreRemoved({ icons: ["a", "b"], packages: ["a", "b"] });
    expect([l.listArtboards(), packages()]).toEqual([expect.arrayContaining(was), ["a", "b", "lone", "s"]]);
  });

  it("an icon that is only in the banner, one the database never had, and a sheet without icons take nothing along", () => {
    l.putArtboards({ items: [board("hero", ["b"], { heroIconId: "a" }), board("strange", ["a", "from_elsewhere"]), board("empty", [])] });
    expect(l.takeOut({ ids: ["a"], declined: ["a"] })).toEqual({ removed: 1, packages: [], artboards: [], waiting: [{ id: "strange", name: "Board strange" }] });
    expect(boards()).toEqual(["hero", "strange", "empty"]);
  });
});

describe("an icon that is approved again brings it back", () => {
  it("the files and the sheets as they were, with their texts; one Undo for several icons", () => {
    const before = [board("s", ["a", "b"]), board("t", ["a"])];
    l.putArtboards({ items: before });
    l.putPackages({ items: [files("a"), sheetFiles("s", ["a", "b"]), sheetFiles("t", ["a"])] });
    const was = { boards: l.listArtboards(), packages: l.listPackages().map((p: { updatedAt: string }) => ({ ...p, updatedAt: "" })) };
    l.takeOut({ ids: ["a", "b"], declined: ["a", "b"] });
    expect([boards(), packages()]).toEqual([[], []]);
    l.putIcons([icon("a"), icon("b")]); // approved again: read from the folder
    expect(l.restoreRemoved({ icons: [], packages: ["a", "b"] })).toEqual({ icons: [], packages: ["a", "s", "t"], artboards: ["s", "t"] });
    expect(l.listArtboards()).toEqual(was.boards);
    expect(l.listPackages().map((p: { updatedAt: string }) => ({ ...p, updatedAt: "" }))).toEqual(was.packages);
    expect(l.restoreRemoved({ icons: [], packages: ["a", "b"] })).toEqual({ icons: [], packages: [], artboards: [] }); // once
  });

  it("one of its icons is enough: the sheet is back and waits for the others", () => {
    l.putArtboards({ items: [board("s", ["a", "b"])] });
    l.takeOut({ ids: ["a"], declined: ["a"] }); l.takeOut({ ids: ["b"], declined: ["b"] });
    expect(l.restoreRemoved({ icons: ["b"], packages: ["b"] })).toEqual({ icons: ["b"], packages: [], artboards: ["s"] });
    expect(l.removedOnSheets()).toEqual({ a: "The a" });
  });

  it("a sheet the user removed by hand stays removed, also when it had gone with an icon before; so does one without its template", () => {
    l.putArtboards({ items: [board("hand", ["a"]), board("again", ["b"]), board("lone", ["c"])] });
    l.putArtboards({ remove: ["hand"] });
    l.takeOut({ ids: ["a", "b", "c"], declined: ["a", "b", "c"] });
    expect(l.restoreRemoved({ icons: ["a", "b"], packages: [] }).artboards).toEqual(["again"]);
    l.putArtboards({ remove: ["again"] });
    l.putTemplates({ remove: ["tpl"] });
    l.takeOut({ ids: ["b"], declined: ["b"] });
    expect(l.restoreRemoved({ icons: ["a", "b", "c"], packages: [] }).artboards).toEqual([]);
  });
});

describe("a sheet that waits for its cells", () => {
  const link = (id: string) => l.fileLinks()[id];
  it("is known as such until every cell has an icon again; then its files are only old", () => {
    l.putArtboards({ items: [board("s", ["a", "b"])] });
    l.putPackages({ items: [sheetFiles("s", ["a", "b"])] });
    expect(link("s")).toMatchObject({ state: "current" });
    l.takeOut({ ids: ["a"], declined: ["a"] });
    expect(link("s")).toMatchObject({ state: "declined", icons: ["The a"], waits: true });
    l.putArtboards({ items: [board("s", ["d", "b"])] }); // the user put another one there
    expect(link("s")).toMatchObject({ state: "declined", icons: ["The a"] });
    expect(link("s").waits).toBeUndefined();
    l.putPackages({ items: [sheetFiles("s", ["d", "b"])] });
    expect(link("s")).toMatchObject({ state: "current" });
  });

  it("also when its files were made before the icon came on it", () => {
    l.putArtboards({ items: [board("s", ["a", "b"])] });
    l.putPackages({ items: [sheetFiles("s", ["b"])] });
    l.takeOut({ ids: ["a"], declined: ["a"] });
    expect(link("s")).toMatchObject({ state: "declined", icons: ["The a"], waits: true });
  });

  it("what is there is never put back to how it was before it left once (2027-01-01: the history may have lost that it came again)", () => {
    l.putPackages({ items: [files("a")] });
    l.putArtboards({ items: [board("lone", ["a"])] });
    l.takeOut({ ids: ["a"] });
    l.restoreRemoved({ icons: ["a"], packages: ["a"] });
    l.putIcons([{ ...icon("a"), label: "Newer" }]);
    l.putPackages({ items: [{ ...files("a"), stem: "Newer_a" }] });
    l.putArtboards({ items: [{ ...board("lone", ["a"]), name: "Newer board" }] });
    for (let n = 0; n < JOURNAL_KEEP + 5; n += 1) l.putTemplates({ items: [{ id: "tpl", name: "T", folder: null, json: { id: "tpl", n } }] });
    l.trimJournal();
    expect(l.restoreRemoved({ icons: ["a"], packages: ["a"] })).toEqual({ icons: [], packages: [], artboards: [] });
    expect([l.listIcons(["a"])[0].label, l.listPackages()[0].stem, l.listArtboards()[0].name]).toEqual(["Newer", "Newer_a", "Newer board"]);
  }, 60000);
});
