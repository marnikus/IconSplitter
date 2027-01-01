// @vitest-environment node
// bridge_library_file_links.test.ts — which icon, and which drawing of it, each finished file was made from (schema 7,
// 2026-12-26, tools/bridge/library/filelinks.mjs, docs/current/sor/library-file-links.md; user: "i need it has a database
// direct link connection with approved declined icons in DB table"). The database keeps the link itself, whatever writes.
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { LIBRARY_SCHEMA, openLibrary } from "../tools/bridge/library/db.mjs";

const svg = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const OLD = svg("M1 1h9"), NEW = svg("M1 1h8"), sha = (text: string) => createHash("sha256").update(text).digest("hex"), mark = (text: string) => sha(text).slice(0, 16);
const MADE = "2026-12-25T10:00:00.000Z";
const icon = (id: string, text = OLD, version = 1) => ({ id, name: id, label: `The ${id}`, svg: text, version, fingerprint: "1:1", tags: [], sourcePath: `icons/${id}/${id}.svg` });
const files = (id: string, from = OLD, version = 1) => ({
  id, kind: "icon", exportDir: `icons/${id}/export`, stem: `Nice_${id}`, svg: from, epsBase64: "AAAA", sheet: null,
  record: { v: 1, pair: { id, base: id, suffix: "_01", dir: `icons/${id}` }, source: { svgPath: `icons/${id}/${id}.svg`, version, fingerprint: `sha256:${sha(from)}` }, timestamps: { committedAt: MADE } },
});
const sheet = (id: string, icons?: Record<string, string>) => ({ ...files(id), kind: "sheet", stem: `Sheet_${id}`, record: { v: 1, pair: { id }, source: { fingerprint: "x" }, timestamps: { committedAt: MADE }, ...(icons === undefined ? {} : { icons }) } });

const dirs: string[] = [], open: Array<{ close: () => void }> = [];
afterEach(() => { for (const l of open.splice(0)) l.close(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true, maxRetries: 5 }); });
const newFile = () => { const d = mkdtempSync(path.join(tmpdir(), "links-")); dirs.push(d); return path.join(d, "library.sqlite"); };
async function lib(file = newFile()) {
  const got = await openLibrary(file);
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib;
}
type Links = Record<string, { state: string } & Record<string, unknown>>;
const states = (l: { fileLinks: (o?: object) => Links }) => Object.fromEntries(Object.entries(l.fileLinks()).map(([id, k]) => [id, k.state]));

describe("a finished file and its icon", () => {
  it("made from the current drawing, from an older one, of an icon that was taken out, or of one the database never had", async () => {
    const l = await lib();
    l.putIcons([icon("same"), icon("changed"), icon("gone")]);
    l.putPackages({ items: [files("same"), files("changed"), files("gone"), files("never")] });
    expect(states(l)).toEqual({ same: "current", changed: "current", gone: "current", never: "unlinked" });
    l.putIcons([icon("changed", NEW, 3)]);
    l.removeIcons(["gone"]);
    expect(states(l)).toEqual({ same: "current", changed: "older", gone: "declined", never: "unlinked" });
    expect(l.fileLinks().changed).toEqual({ kind: "icon", name: "Nice_changed", state: "older", made: mark(OLD), at: MADE, versions: [1, 3] });
    expect(l.fileLinks().same).toEqual({ kind: "icon", name: "Nice_same", state: "current", made: mark(OLD), at: MADE });
  });

  it("follows every write: made again, taken back, approved again, removed", async () => {
    const l = await lib();
    l.putIcons([icon("a"), icon("b")]);
    l.putPackages({ items: [files("a"), files("b")] });
    l.putIcons([icon("a", NEW, 2)]);
    l.putPackages({ items: [files("a", NEW, 2)] });
    expect(states(l)).toEqual({ a: "current", b: "current" });
    l.putIcons([icon("a", OLD, 1)]);
    expect(states(l).a).toBe("older"); // the drawing went back: the files are of the other one
    l.removeIcons(["b"]);
    l.putIcons([icon("b")]);
    expect(states(l).b).toBe("current");
    l.putPackages({ remove: ["a"] });
    expect(states(l)).toEqual({ b: "current" });
    l.restoreRemoved({ packages: ["a"] });
    expect(states(l)).toEqual({ a: "older", b: "current" });
  });

  it("a sheet is linked to every icon on it, by the drawings its record names; an older record says nothing of them", async () => {
    const l = await lib();
    l.putIcons([icon("one"), icon("two"), icon("three")]);
    l.putPackages({ items: [sheet("s-same", { one: mark(OLD) }), sheet("s-old", { one: mark(OLD), two: mark(OLD) }), sheet("s-gone", { two: mark(OLD), three: mark(OLD), elsewhere: mark(OLD) }), sheet("s-ancient")] });
    l.putIcons([icon("two", NEW, 2)]);
    l.removeIcons(["three"]);
    expect(states(l)).toEqual({ "s-same": "current", "s-old": "older", "s-gone": "declined", "s-ancient": "unknown" });
    expect(l.fileLinks()["s-old"].icons).toEqual(["The two"]);
    expect(l.fileLinks()["s-gone"].icons).toEqual(["The three"]);
  });

  it("an icon the database never had is declined: its finished files are of a declined icon from then on", async () => {
    const l = await lib();
    l.putPackages({ items: [files("never"), files("other")] });
    expect(states(l)).toEqual({ never: "unlinked", other: "unlinked" });
    expect(l.removeIcons(["never", "nothing-of-it"])).toBe(0);
    expect(states(l)).toEqual({ never: "declined", other: "unlinked" });
    expect(l.removedIcons()).toEqual({ never: "Nice_never" });
    l.putIcons([icon("never")]);
    expect(states(l).never).toBe("current");
  });

  it("the app is sent only what is not as it should be, and the drawings it asks for", async () => {
    const l = await lib();
    l.putIcons([icon("cat"), icon("dog", NEW)]);
    l.putPackages({ items: [files("cat"), files("dog", NEW), files("never")] });
    expect(l.openLinks()).toEqual({ links: { never: l.fileLinks().never }, current: 2 });
    expect(Object.keys(l.openLinks({ also: [mark(NEW)] }).links)).toEqual(["dog", "never"]);
  });

  it("an approved icon that has no finished files yet is named too, until it has them (2027-01-01); a sheet's files are not its own", async () => {
    const l = await lib();
    l.putIcons([icon("cat"), icon("dog")]);
    l.putPackages({ items: [files("cat"), sheet("s", { dog: mark(OLD) })] });
    expect(l.openLinks()).toEqual({ links: { dog: { kind: "icon", name: "The dog", state: "none", at: expect.stringMatching(/^20/) } }, current: 2 });
    l.putPackages({ items: [files("dog")] });
    expect(l.openLinks()).toEqual({ links: {}, current: 3 });
    l.putPackages({ remove: ["cat"] });
    expect(l.openLinks().links.cat).toMatchObject({ state: "none" });
    l.removeIcons(["cat"]);
    expect(l.openLinks().links).toEqual({});
  });

  it("the link is a table of the database: anything that opens the file can ask it", async () => {
    const file = newFile(), l = await lib(file);
    l.putIcons([icon("cat")]);
    l.putPackages({ items: [files("cat")] });
    l.putIcons([icon("cat", NEW, 2)]);
    const db = new DatabaseSync(file, { readOnly: true });
    expect(db.prepare("SELECT icon_id, version, drawing FROM package_icons WHERE package_id = 'cat'").get()).toEqual({ icon_id: "cat", version: 1, drawing: mark(OLD) });
    expect(db.prepare("SELECT package_id, state FROM package_links WHERE icon_id = 'cat'").get()).toEqual({ package_id: "cat", state: "older" });
    db.close();
  });

  it("a database from before is linked when it is opened", async () => {
    const file = newFile(), before = await lib(file);
    before.putIcons([icon("cat", NEW, 2), icon("dog")]);
    before.putPackages({ items: [files("cat"), files("dog"), sheet("s", { cat: mark(OLD) })] });
    open.pop(); before.close();
    const db = new DatabaseSync(file);
    db.exec("DROP VIEW package_links; DROP TRIGGER package_linked; DROP TRIGGER package_relinked; DROP TRIGGER package_unlinked; DROP TABLE package_icons; UPDATE meta SET value = '6' WHERE key = 'schema'");
    db.close();
    const l = await lib(file);
    expect(LIBRARY_SCHEMA).toBeGreaterThanOrEqual(10);
    expect(states(l)).toEqual({ cat: "older", dog: "current", s: "older" });
  });
});

describe("whole export records", () => {
  it("answers the records of the asked files as they were saved", async () => {
    const l = await lib();
    l.putPackages({ items: [files("cat"), files("dog")] });
    expect(l.packageRecords(["cat", "nope"])).toEqual({ cat: files("cat").record });
  });

  it("of an icon without finished files the record it came with: its text and name are in it", async () => {
    const l = await lib(), came = { ...files("cat").record, uploadName: "A_cat", metadata: { title: "A cat", state: "accepted" } };
    l.putIcons([{ ...icon("cat"), exportRecord: came }, icon("dog")]);
    expect([l.packageRecords(["cat", "dog"]), l.cameWith(["cat", "dog"])]).toEqual([{}, { cat: came }]);
    l.putPackages({ items: [files("cat")] });
    expect([l.packageRecords(["cat"]), l.cameWith(["cat"])]).toEqual([{ cat: files("cat").record }, {}]);
  });
});
