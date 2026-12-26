// @vitest-environment node
// bridge_library_speed.test.ts — the library database answers from ready texts (2026-12-26,
// docs/current/sor/library-db-speed.md; user: "make sure it reads in DB and out is optimized and takes less than right
// now at least 80% quicker"). Whatever was written, by whomever, a list kept in memory says what a list read anew says;
// a file from before has its lines made when it is opened.
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary } from "../tools/bridge/library/db.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { closeLibraries, handleLibrary } from "../tools/bridge/library/routes.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const made: string[] = [], open: Array<{ close: () => void }> = [];
afterEach(async () => {
  for (const lib of open.splice(0)) lib.close();
  await closeLibraries();
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tempFile = () => { const d = mkdtempSync(path.join(tmpdir(), "library-speed-")); made.push(d); return path.join(d, "library.sqlite"); };
async function lib(file: string) {
  const got = await openLibrary(file);
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib;
}
const icon = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: `${id}_AI`, label: `Label "${id}"`, style: "", category: "ui", svg: SVG, fingerprint: "10:100", version: 1, title: `${id} icon`, description: "A\nsquare.", tags: ["a", "b"],
  pair: { id }, exportRecord: null, index: { v: 1, id }, usage: [], sourceRoot: "lib", sourcePath: `ui/${id}_AI.svg`, approvedAt: "2026-12-18T10:00:00.000Z", asset: { id, label: id }, ...over,
});
const SETTINGS = { fingerprint: "s1", effective: { badge: "x".repeat(5000), text: 'a "quoted" word' } };
const pkg = (id: string, over: Record<string, unknown> = {}) => ({
  id, kind: "icon", exportDir: `day/${id}/export`, stem: `${id}_stock`, svg: SVG, epsBase64: "JSFQUw==", sheet: null,
  record: { v: 1, pair: { id }, uploadName: `${id} name`, source: { svgPath: `${id}.svg`, version: 1, fingerprint: "f" }, settings: SETTINGS, metadata: { state: "accepted", fingerprint: "m" } }, ...over,
});
const board = (id: string, placedIds: string[], over: Record<string, unknown> = {}) => ({ id, templateId: "tpl", name: id, folder: null, exportedAt: null, uploadName: null, json: { id, placedIds }, ...over });

type Lib = Record<string, (...a: unknown[]) => unknown>;
const everything = (l: Lib) => ({
  icons: l.listIcons(), indexes: l.iconIndexes(), saved: l.savedIcons(), svgs: l.iconSvgs(["a", "b", "c", "d"]), packages: l.listPackages(), brief: l.savedPackages(),
  templates: l.listTemplates(), artboards: l.listArtboards(), removed: l.removedIcons(), onSheets: l.removedOnSheets(),
});

describe("lists kept ready", () => {
  it("say after every write what a database opened anew says", async () => {
    const file = tempFile(), l = await lib(file) as Lib;
    const same = async () => { const other = await openLibrary(file); try { expect(everything(l)).toEqual(everything(other.lib)); } finally { other.lib.close(); } };
    everything(l); // all of it is in memory from here on
    const writes: Array<() => unknown> = [
      () => l.putIcons([icon("b"), icon("a", { usage: [{ artboardId: "z", at: "2026-01-02" }, { artboardId: "y", at: "2026-01-01" }] })]),
      () => l.putArtboards({ items: [board("s1", ["a", "~empty:0", "c"], { exportedAt: "2026-12-05T00:00:00.000Z" })] }),
      () => l.putIcons([icon("c", { sourcePath: "aa/first.svg" })]),
      () => l.putIcons([icon("a", { svg: SVG.replace("M3 3", "M4 4"), version: 2, sourcePath: "zz/last.svg", index: null })]),
      () => l.putPackages({ items: [pkg("p2"), pkg("p1", { exportDir: "a/export" })] }),
      () => l.putPackages({ items: [pkg("p2", { sheet: { icons: [{ id: "a" }] }, kind: "sheet", epsBase64: null })], remove: ["p1"] }),
      () => l.removeIcons(["c", "b"]),
      () => l.putTemplates({ items: [{ id: "t", name: "T", folder: "f", json: { id: "t" } }] }),
      () => l.revertChange((l.listChanges() as Array<{ seq: number; kind: string }>).find((c) => c.kind === "icon")!.seq),
      () => l.putArtboards({ items: [board("s1", ["b"], { exportedAt: "2026-12-06T00:00:00.000Z" })] }),
      () => l.putArtboards({ items: [], remove: ["s1"] }),
    ];
    for (const write of writes) { write(); await same(); }
  });

  it("a write that is refused leaves them as they were", async () => {
    const file = tempFile(), l = await lib(file) as Lib;
    l.putIcons([icon("a")]); l.putPackages({ items: [pkg("p1")] });
    const before = everything(l), other = new DatabaseSync(file);
    other.exec("BEGIN IMMEDIATE"); // another program is writing
    expect(() => l.putIcons([icon("a", { version: 9 }), icon("b")])).toThrow();
    expect(() => l.putPackages({ items: [pkg("p2", { record: { v: 1, settings: { fingerprint: "s9", big: "y".repeat(900) } } })] })).toThrow();
    other.exec("ROLLBACK"); other.close();
    expect(everything(l)).toEqual(before);
    l.putPackages({ items: [pkg("p2", { record: { v: 1, settings: { fingerprint: "s9", big: "y".repeat(900) } } })] });
    expect((l.listPackages() as Array<{ id: string; record: { settings: unknown } }>).find((p) => p.id === "p2")!.record.settings).toEqual({ fingerprint: "s9", big: "y".repeat(900) });
  });

  it("follow what another program writes into the file", async () => {
    const file = tempFile(), l = await lib(file) as Lib;
    l.putIcons([icon("a"), icon("b")]); everything(l);
    const other = new DatabaseSync(file);
    other.exec("UPDATE icons SET title = 'Seen', updated_at = '2030-01-01T00:00:00.000Z' WHERE id = 'a'; DELETE FROM icons WHERE id = 'b'"); // an older helper knows no lines
    other.close();
    expect(l.listIcons()).toMatchObject([{ id: "a", title: "Seen", updatedAt: "2030-01-01T00:00:00.000Z" }]);
    expect(Object.keys(l.savedIcons() as object)).toEqual(["a"]);
  });

  it("a save that changes nothing writes nothing: no history entry, the same time", async () => {
    const l = await lib(tempFile()) as Lib;
    l.putIcons([icon("a")]); l.putPackages({ items: [pkg("p")] }); l.putArtboards({ items: [board("s", ["a"])] });
    const before = everything(l), entries = (l.listChanges() as unknown[]).length;
    await new Promise((r) => setTimeout(r, 5));
    l.putIcons([icon("a")]); l.putPackages({ items: [pkg("p")] }); l.putArtboards({ items: [board("s", ["a"])] });
    expect(everything(l)).toEqual(before);
    expect(l.listChanges()).toHaveLength(entries);
  });
});

describe("export settings kept once", () => {
  const call = async (file: string, url: string, body: unknown) => {
    let out: Record<string, unknown> = {};
    const json = (_res: unknown, _status: number, value: Record<string, unknown>) => { out = value; return 0; };
    await handleLibrary({ method: "POST" }, {}, url, { readBody: async () => JSON.stringify(body), json, file });
    return out as { packages: Array<{ id: string; record: { settings: Record<string, unknown> } }>; settings?: Record<string, unknown> };
  };
  it("are named in the list for a page that can put them back, and whole for an older page", async () => {
    const file = tempFile();
    await call(file, "/library/packages/put", { items: [pkg("p1"), pkg("p2")] });
    const old = await call(file, "/library/packages/list", {});
    expect(old.packages.map((p) => p.record.settings)).toEqual([SETTINGS, SETTINGS]);
    expect(old.settings).toBeUndefined();
    const shared = await call(file, "/library/packages/list", { shared: true });
    const names = shared.packages.map((p) => p.record.settings.same);
    expect(names[0]).toBe(names[1]);
    expect(shared.packages[0].record.settings.fingerprint).toBe("s1");
    expect(shared.settings).toEqual({ [names[0] as string]: SETTINGS });
    await call(file, "/library/packages/put", { items: [{ ...pkg("p1"), record: shared.packages[0].record }] }); // sent back with the name only: still kept whole
    expect((await call(file, "/library/packages/list", {})).packages.map((p) => p.record.settings)).toEqual([SETTINGS, SETTINGS]);
  });
  it("an icon's own copy of the record comes back whole", async () => {
    const l = await lib(tempFile()) as Lib, record = pkg("a").record;
    l.putIcons([icon("a", { exportRecord: record })]);
    expect(l.iconDocs("a")).toMatchObject({ exportRecord: record });
    l.removeIcons(["a"]);
    l.revertChange((l.listChanges() as Array<{ seq: number }>)[0].seq);
    expect(l.iconDocs("a")).toMatchObject({ exportRecord: record });
  });
});

describe("icons, their earlier drawings and the artboards that show them", () => {
  it("an icon has one row, its current drawing; the ones before are kept, newest first", async () => {
    const l = await lib(tempFile()) as Lib;
    for (const n of [1, 2, 3]) l.putIcons([icon("a", { version: n, svg: SVG.replace("M3 3", `M${n} ${n}`) })]);
    l.putIcons([icon("a", { version: 3, svg: SVG.replace("M3 3", "M3 3"), title: "only a new title" })]);
    expect(l.listIcons()).toMatchObject([{ id: "a", version: 3 }]);
    expect((l.iconVersions("a") as Array<{ version: number; svg: string }>).map((v) => [v.version, v.svg.includes(`M${v.version} ${v.version}`)])).toEqual([[2, true], [1, true]]);
    for (let n = 0; n < 25; n += 1) l.putIcons([icon("a", { version: 10 + n, svg: SVG.replace("M3 3", `M9 ${n}`) })]);
    expect(l.iconVersions("a")).toHaveLength(20);
  });
  it("knows which artboards show an icon, and which icons on artboards were taken out — until they are approved again", async () => {
    const l = await lib(tempFile()) as Lib;
    l.putIcons([icon("a"), icon("b"), icon("c")]);
    expect((l.savedIcons() as Record<string, unknown[]>).a[3]).toBe(createHash("sha256").update(SVG).digest("hex").slice(0, 16)); // what finished files are compared with
    l.putArtboards({ items: [board("s1", ["a", "~empty:0", "a", "b"]), board("s2", ["a"]), { ...board("s3", []), json: { id: "s3", placedIds: ["~empty:gone:b"], heroIconId: "c" } }] });
    expect(l.artboardsWith("a")).toEqual(["s1", "s2"]);
    expect(l.artboardsWith("b")).toEqual(["s1", "s3"]); // a cell that remembers its lost icon still belongs to it
    expect(l.artboardsWith("c")).toEqual(["s3"]);
    l.removeIcons(["b", "never there"]);
    expect(l.removedIcons()).toEqual({ b: 'Label "b"' });
    expect(l.removedOnSheets()).toEqual({ b: 'Label "b"' });
    l.putArtboards({ items: [board("s1", ["a"])], remove: ["s3"] });
    expect(l.artboardsWith("b")).toEqual([]);
    expect(l.removedOnSheets()).toEqual({});
    l.putIcons([icon("b")]);
    expect(l.removedIcons()).toEqual({});
  });
});

it("a file from before (schema 5) gets its lines, links and removed icons when it is opened, and loses nothing", async () => {
  const file = tempFile(), first = await lib(file) as Lib;
  first.putIcons([icon("a", { exportRecord: pkg("a").record }), icon("b"), icon("gone")]);
  first.putArtboards({ items: [board("s1", ["a", "gone"], { exportedAt: "2026-12-05T00:00:00.000Z" })] });
  first.putPackages({ items: [pkg("p1")] });
  first.removeIcons(["gone"]);
  const before = everything(first);
  open.splice(0).forEach((l) => l.close());
  const db = new DatabaseSync(file);
  for (const { type, name } of db.prepare("SELECT type, name FROM sqlite_master WHERE type = 'trigger' OR name IN ('icon_rows', 'package_rows', 'record_settings', 'artboard_icons', 'icon_versions', 'removed_icons')").all()) db.exec(`DROP ${type} IF EXISTS ${name}`);
  db.exec("UPDATE meta SET value = '5' WHERE key = 'schema'");
  db.prepare("UPDATE icons SET export_json = ? WHERE id = 'a'").run(JSON.stringify(pkg("a").record));
  db.close();
  const again = await lib(file) as Lib;
  expect(everything(again)).toEqual(before);
  expect(again.artboardsWith("gone")).toEqual(["s1"]);
  expect(again.iconDocs("a")).toMatchObject({ exportRecord: pkg("a").record });
});
