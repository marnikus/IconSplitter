// @vitest-environment node
// bridge_library_databases.test.ts — which database the helper works from
// (2026-12-22, tools/bridge/library/databases.mjs; docs/current/sor/library-db-manage.md).
// User: "add path for database so user can link it, also say where to find it, and how build new one and manage
// others". Real SQLite on temp files; the settings file is a temp file too — never the one in the user's home.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { createDatabases } from "../tools/bridge/library/databases.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { closeLibraries, handleLibrary } from "../tools/bridge/library/routes.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const icon = (id: string) => ({ id, name: id, label: id, svg: SVG, tags: [], usage: [] });
type Out = { status: number; body: Record<string, unknown> };
type Row = { path: string; name: string; current: boolean; exists: boolean; counts: { icons: number } | null; reason: string | null };

let dir = "", home = "", settings = "";
let dbs: unknown;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "library-dbs-"));
  home = path.join(dir, "IconSplitter");
  settings = path.join(home, "databases.json");
  dbs = createDatabases({ defaultFile: path.join(home, "library.sqlite"), settings });
});
afterEach(async () => { await closeLibraries(); rmSync(dir, { recursive: true, force: true }); });

async function call(method: string, url: string, body?: unknown, during?: () => Promise<unknown>): Promise<Out> {
  let out: Out = { status: 0, body: {} };
  const json = (_res: unknown, status: number, value: Record<string, unknown>) => { out = { status, body: value }; return 0; };
  const readBody = async () => { await during?.(); return body === undefined ? "" : JSON.stringify(body); };
  await handleLibrary({ method }, {}, url, { readBody, json, databases: dbs });
  return out;
}
const post = (url: string, body: unknown = {}) => call("POST", url, body);
const rows = async (): Promise<Row[]> => (await call("GET", "/library/databases")).body.databases as Row[];
const icons = async () => ((await call("GET", "/library/status")).body.counts as { icons: number } | undefined)?.icons;

describe("which database is used", () => {
  it("starts on the default file, says where it is, and lists it", async () => {
    const at = path.join(home, "library.sqlite");
    expect((await call("GET", "/library/status")).body).toMatchObject({ available: true, path: at });
    const got = (await call("GET", "/library/databases")).body;
    expect(got).toMatchObject({ ok: true, current: at, folder: home, pinned: false });
    expect(await rows()).toMatchObject([{ path: at, name: "library", current: true, exists: true, counts: { icons: 0 }, reason: null }]);
  });

  it("a new one is made by name in the default folder and used; going back finds the first one as it was", async () => {
    await post("/library/icons/put", { icons: [icon("a"), icon("b")] });
    const made = await post("/library/databases/create", { path: "Christmas icons" });
    expect(made).toMatchObject({ status: 200, body: { ok: true, current: path.join(home, "Christmas icons.sqlite") } });
    expect(await icons()).toBe(0);
    expect((await rows()).map((r) => [r.name, r.current, r.counts?.icons])).toEqual([["Christmas icons", true, 0], ["library", false, 2]]);
    expect((await post("/library/databases/use", { path: path.join(home, "library.sqlite") })).status).toBe(200);
    expect(await icons()).toBe(2);
  });

  it("the choice is kept for the helper's next start; a --library file wins over it and is said to", async () => {
    await call("GET", "/library/status");
    await post("/library/databases/create", { path: "second" });
    dbs = createDatabases({ defaultFile: path.join(home, "library.sqlite"), settings });
    expect((await call("GET", "/library/status")).body.path).toBe(path.join(home, "second.sqlite"));
    const flag = path.join(dir, "flag", "own.sqlite");
    dbs = createDatabases({ defaultFile: path.join(home, "library.sqlite"), settings, pinnedFile: flag });
    expect((await call("GET", "/library/databases")).body).toMatchObject({ current: flag, pinned: true });
  });

  it("links an existing file elsewhere — also from a quoted path, and from its folder", async () => {
    const other = path.join(dir, "other");
    mkdirSync(other);
    expect((await post("/library/databases/create", { path: path.join(other, "library.sqlite") })).status).toBe(200);
    await post("/library/icons/put", { icons: [icon("x")] });
    await post("/library/databases/use", { path: path.join(home, "library.sqlite") }).then((r) => expect(r.status).toBe(400)); // never made: not there
    await post("/library/databases/create", { path: "library" });
    expect(await icons()).toBe(0);
    expect((await post("/library/databases/use", { path: `"${path.join(other, "library.sqlite")}"` })).status).toBe(200);
    expect(await icons()).toBe(1);
    await post("/library/databases/use", { path: path.join(home, "library.sqlite") });
    expect((await post("/library/databases/use", { path: other })).status).toBe(200);
    expect(await icons()).toBe(1);
  });
});

describe("what is refused — the current database stays", () => {
  const refused = async (route: string, at: string, why: RegExp) => {
    const before = (await call("GET", "/library/status")).body.path;
    const out = await post(route, { path: at });
    expect(out.status).toBe(400);
    expect(String(out.body.reason)).toMatch(why);
    expect((await call("GET", "/library/status")).body.path).toBe(before);
  };

  it("a link to a missing file never makes an empty database", async () => {
    const typo = path.join(home, "librarry.sqlite");
    await refused("/library/databases/use", typo, /no file/i);
    expect(existsSync(typo)).toBe(false);
  });

  it("a file that is not an IconSplitter database is refused and not changed", async () => {
    const { DatabaseSync } = await import("node:sqlite" as string) as { DatabaseSync: new (f: string) => { exec: (s: string) => void; close: () => void } };
    const foreign = path.join(dir, "photos.db");
    const db = new DatabaseSync(foreign);
    db.exec("CREATE TABLE photos (id TEXT)");
    db.close();
    const before = readFileSync(foreign);
    await refused("/library/databases/use", foreign, /not an Icon ?Splitter/i);
    expect(readFileSync(foreign).equals(before)).toBe(true);
    const words = path.join(dir, "notes.sqlite");
    writeFileSync(words, "just text");
    await refused("/library/databases/use", words, /not an Icon ?Splitter/i);
  });

  it("a database of a newer app version is refused", async () => {
    await call("GET", "/library/status");
    await post("/library/databases/create", { path: "newer" });
    await post("/library/databases/create", { path: "library-2" });
    const { DatabaseSync } = await import("node:sqlite" as string) as { DatabaseSync: new (f: string) => { exec: (s: string) => void; close: () => void } };
    const db = new DatabaseSync(path.join(home, "newer.sqlite"));
    db.exec("UPDATE meta SET value = '99' WHERE key = 'schema'");
    db.close();
    await refused("/library/databases/use", path.join(home, "newer.sqlite"), /newer/i);
  });

  it("create never overwrites; bad names, other file types, network paths and missing folders are refused", async () => {
    await call("GET", "/library/status");
    await refused("/library/databases/create", "library", /already/i);
    await refused("/library/databases/create", "", /name|path/i);
    await refused("/library/databases/create", "a:b?", /name/i);
    await refused("/library/databases/create", path.join(dir, "x.txt"), /\.sqlite/);
    await refused("/library/databases/create", path.join(dir, "nowhere", "x.sqlite"), /folder/i);
    await refused("/library/databases/use", "\\\\server\\share\\library.sqlite", /network/i);
  });

  it("a remembered file that is gone is said — no empty one is made in its place", async () => {
    await call("GET", "/library/status");
    await post("/library/databases/create", { path: "usb" });
    await closeLibraries();
    for (const end of ["", "-wal", "-shm"]) rmSync(path.join(home, `usb.sqlite${end}`), { force: true });
    dbs = createDatabases({ defaultFile: path.join(home, "library.sqlite"), settings });
    const s = (await call("GET", "/library/status")).body;
    expect(s).toMatchObject({ available: false, path: path.join(home, "usb.sqlite") });
    expect(String(s.reason)).toMatch(/not there/);
    expect(existsSync(path.join(home, "usb.sqlite"))).toBe(false);
    expect((await rows()).find((r) => r.name === "usb")).toMatchObject({ current: true, exists: false, counts: null });
    expect((await post("/library/databases/use", { path: path.join(home, "library.sqlite") })).status).toBe(200);
  });

  it("a write already on its way when the database is switched lands in neither", async () => {
    await call("GET", "/library/status");
    const out = await call("POST", "/library/icons/put", { icons: [icon("late")] }, () => post("/library/databases/create", { path: "second" }));
    expect(out.status).toBe(409);
    expect(await icons()).toBe(0);
    await post("/library/databases/use", { path: path.join(home, "library.sqlite") });
    expect(await icons()).toBe(0);
  });
});

describe("keeping the list and a copy", () => {
  it("forget takes a database off the list and leaves its file; the current one stays listed", async () => {
    await call("GET", "/library/status");
    const away = path.join(dir, "away.sqlite");
    await post("/library/databases/create", { path: away });
    await post("/library/databases/use", { path: path.join(home, "library.sqlite") });
    expect((await rows()).map((r) => r.name)).toEqual(["library", "away"]);
    expect((await post("/library/databases/forget", { path: away })).status).toBe(200);
    expect((await rows()).map((r) => r.name)).toEqual(["library"]);
    expect(existsSync(away)).toBe(true);
    expect((await post("/library/databases/forget", { path: path.join(home, "library.sqlite") })).status).toBe(400);
  });

  it("a back-up is one complete file: it can be linked and holds everything", async () => {
    await post("/library/icons/put", { icons: [icon("a"), icon("b"), icon("c")] });
    const out = await post("/library/databases/backup");
    const file = String(out.body.file);
    expect(path.dirname(file)).toBe(path.join(home, "backups"));
    expect(existsSync(`${file}-wal`)).toBe(false);
    expect((await rows()).map((r) => r.name)).toEqual(["library"]); // a copy is not offered as a database to work in
    await post("/library/databases/use", { path: file });
    expect(await icons()).toBe(3);
  });

  it("a broken settings file is read as none", async () => {
    mkdirSync(home, { recursive: true });
    writeFileSync(settings, "{ not json");
    expect((await call("GET", "/library/status")).body).toMatchObject({ available: true, path: path.join(home, "library.sqlite") });
  });
});
