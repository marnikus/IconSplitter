// @vitest-environment node
// bridge_library_state.test.ts — everything the app saves lives in the database (2026-12-24,
// tools/bridge/library/state.mjs; docs/current/sor/state-database.md). User: "everything we save we save in database
// now, nothing in JSON files only or in the browser". Real SQLite on temp files.
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { AUTO_KEEP } from "../tools/bridge/library/autobackup.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { createDatabases } from "../tools/bridge/library/databases.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { closeLibraries, handleLibrary } from "../tools/bridge/library/routes.mjs";

type Doc = { text: string; rev: number; at: string };
type Out = { status: number; body: Record<string, unknown> & { docs: Record<string, Doc>; saved: Record<string, number>; conflicts: Record<string, Doc>; rev: number; before: number } };
const PROMPT = "iconSplitter.svg.prompt.v1", LOG = "iconSplitter.log.v1", RUNS = "iconSplitter.stockUpload.batches.v1";

let dir = "", home = "";
let dbs: unknown;
const open = () => createDatabases({ defaultFile: path.join(home, "library.sqlite"), settings: path.join(home, "databases.json") });
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "library-state-"));
  home = path.join(dir, "IconSplitter");
  dbs = open();
});
afterEach(async () => { await closeLibraries(); rmSync(dir, { recursive: true, force: true }); });

async function post(url: string, body: unknown = {}): Promise<Out> {
  let out = { status: 0, body: {} } as Out;
  const json = (_res: unknown, status: number, value: Out["body"]) => { out = { status, body: value }; return 0; };
  await handleLibrary({ method: "POST" }, {}, url, { readBody: async () => JSON.stringify(body), json, databases: dbs });
  return out;
}
const put = (items: unknown[], more = {}) => post("/library/state/put", { items, ...more });
const get = (since = 0) => post("/library/state/get", { since });

describe("the restore route (2026-12-26, remove-without-file.md)", () => {
  it("brings back what was removed last and says which; a request that names nothing changes nothing", async () => {
    const icon = { id: "cat", name: "cat", label: "Cat", svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>', version: 1, fingerprint: "1:1", tags: [] };
    expect((await post("/library/icons/put", { icons: [icon] })).status).toBe(200);
    expect((await post("/library/icons/remove", { ids: ["cat"] })).body).toMatchObject({ ok: true, removed: 1 });
    expect((await post("/library/restore", {})).body).toMatchObject({ ok: true, icons: [], packages: [] });
    expect((await post("/library/restore", { icons: ["cat"], packages: ["cat"] })).body).toMatchObject({ ok: true, icons: ["cat"], packages: [] });
    expect(((await post("/library/icons/list")).body as unknown as { icons: Array<{ id: string }> }).icons.map((i) => i.id)).toEqual(["cat"]);
  });
});

describe("the app's state in the database", () => {
  it("keeps any text under its key, and answers all of it with the database's path", async () => {
    const got = await put([{ key: PROMPT, text: "a prompt, not JSON — ě 図" }, { key: "batch-prefs-v1", text: "{}" }]);
    expect(got).toMatchObject({ status: 200, body: { ok: true, path: path.join(home, "library.sqlite") } });
    const all = (await get()).body;
    expect(all.docs[PROMPT].text).toBe("a prompt, not JSON — ě 図");
    expect(all.docs["batch-prefs-v1"].text).toBe("{}");
    expect(all.docs[PROMPT].rev).toBe(got.body.saved[PROMPT]);
    expect(Date.parse(all.docs[PROMPT].at)).toBeGreaterThan(Date.now() - 60_000);
    expect(all.rev).toBe(got.body.rev);
  });

  it("is still there after the helper was started again", async () => {
    await put([{ key: PROMPT, text: "kept" }]);
    await closeLibraries();
    dbs = open();
    expect((await get()).body.docs[PROMPT].text).toBe("kept");
  });

  it("answers only what changed since a number; a removed one comes as empty", async () => {
    const first = (await put([{ key: PROMPT, text: "1" }, { key: LOG, text: "l" }])).body.rev;
    await put([{ key: PROMPT, text: "" }]);
    expect((await get(first)).body.docs).toEqual({ [PROMPT]: expect.objectContaining({ text: "" }) });
    expect(Object.keys((await get()).body.docs).sort()).toEqual([LOG, PROMPT].sort());
  });

  it("a save that rests on an older copy is not written — it is told what is there now", async () => {
    const mine = (await put([{ key: PROMPT, text: "mine", base: 0 }])).body.saved[PROMPT];
    const theirs = (await put([{ key: PROMPT, text: "theirs", base: mine }])).body.saved[PROMPT];
    const late = (await put([{ key: PROMPT, text: "late", base: mine }, { key: LOG, text: "fine", base: 0 }])).body;
    expect(late.conflicts).toEqual({ [PROMPT]: expect.objectContaining({ text: "theirs", rev: theirs }) });
    expect(Object.keys(late.saved)).toEqual([LOG]);
    expect((await get()).body.docs[PROMPT].text).toBe("theirs");
    expect((await put([{ key: PROMPT, text: "late", base: theirs }])).body.conflicts).toEqual({}); // now it knows
    expect((await get()).body.docs[PROMPT].text).toBe("late");
  });

  it("the same text again is no change: its number stays", async () => {
    const one = (await put([{ key: PROMPT, text: "same", base: 0 }])).body;
    const two = (await put([{ key: PROMPT, text: "same", base: 0 }])).body;
    expect(two.conflicts).toEqual({});
    expect(two.saved[PROMPT]).toBe(one.saved[PROMPT]);
    expect(two.rev).toBe(one.rev);
  });

  it("all of a save or nothing: a foreign key refuses the whole request", async () => {
    const out = await put([{ key: PROMPT, text: "x" }, { key: "passwords", text: "x" }]);
    expect(out.status).toBe(400);
    expect((await get()).body.docs).toEqual({});
  });

  it("a page that still works for another database is refused (409), nothing lands in the wrong one", async () => {
    const old = (await get()).body.path;
    await post("/library/databases/create", { path: "second" });
    expect((await put([{ key: PROMPT, text: "x" }], { path: old })).status).toBe(409);
    expect((await get()).body.docs).toEqual({});
  });
});

describe("what was there before", () => {
  it("the upload records of a schema-4 file are the state now, and its new saves are numbered", async () => {
    const file = path.join(home, "library.sqlite");
    await put([{ key: RUNS, text: '{"v":1,"batches":[1]}' }]);
    await closeLibraries();
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
    const db = new DatabaseSync(file);
    db.exec("ALTER TABLE documents DROP COLUMN rev; UPDATE meta SET value = '4' WHERE key = 'schema'");
    db.close();
    dbs = open();
    expect((await get()).body.docs[RUNS].text).toBe('{"v":1,"batches":[1]}');
    expect((await put([{ key: PROMPT, text: "new" }])).body.saved[PROMPT]).toBeGreaterThan(0);
  });

  it("a page of the version before still reads and writes the upload records", async () => {
    const rev = (await put([{ key: PROMPT, text: "x" }])).body.rev;
    await post("/library/documents/put", { items: [{ key: RUNS, text: '{"v":1}' }] });
    expect((await get(rev)).body.docs).toEqual({ [RUNS]: expect.objectContaining({ text: '{"v":1}' }) });
    await put([{ key: RUNS, text: "" }]);
    expect((await post("/library/documents/get", { keys: [RUNS] })).body.documents).toEqual({});
  });
});

describe("the history window keeps the upload records' changes — and does not fill the disk with them", () => {
  const lines = async () => (await post("/library/changes/list")).body.changes as Array<{ seq: number; id: string }>;
  it("a page's own state leaves no line; an upload record does and can be put back", async () => {
    await put([{ key: LOG, text: "a" }, { key: RUNS, text: '{"n":1}' }]);
    expect((await lines()).map((c) => c.id)).toEqual([RUNS]);
  });
  it("many saves in a row are one line: from before the first to after the last", async () => {
    await put([{ key: RUNS, text: '{"n":0}' }]);
    for (let n = 1; n <= 30; n++) await put([{ key: RUNS, text: `{"n":${n}}` }]);
    const all = await lines();
    expect(all).toHaveLength(1);
    expect((await post("/library/changes/revert", { seq: all[0].seq })).status).toBe(200);
    expect((await get()).body.docs[RUNS].text).toBe(""); // before the first save there was none
  });
});

describe("what a browser held that the database has differently is kept aside", () => {
  it("stores it whole, once more each time, and counts nothing as state", async () => {
    const out = await post("/library/state/aside", { note: "browser of 2026-12-24", items: [{ key: PROMPT, text: "old" }] });
    expect(out.status).toBe(200);
    expect((await get()).body.docs).toEqual({});
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
    const db = new DatabaseSync(path.join(home, "library.sqlite"), { readOnly: true });
    const row = db.prepare("SELECT note, json FROM aside").get() as { note: string; json: string };
    db.close();
    expect(row.note).toBe("browser of 2026-12-24");
    expect(JSON.parse(row.json)).toEqual([{ key: PROMPT, text: "old" }]);
  });
});

describe("one back-up a day by itself", () => {
  const files = () => { const at = path.join(home, "backups"); return existsSync(at) ? readdirSync(at).sort() : []; };
  it("the first look of a day makes one complete copy; the second none", async () => {
    await put([{ key: PROMPT, text: "in the copy" }]);
    await closeLibraries();
    dbs = open();
    await get();
    await get();
    expect(files()).toHaveLength(1);
    expect(files()[0]).toMatch(/^library auto \d{4}-\d{2}-\d{2}\.sqlite$/);
    await post("/library/databases/use", { path: path.join(home, "backups", files()[0]) });
    expect((await get()).body.docs[PROMPT].text).toBe("in the copy");
  });
  it("keeps the newest ones, and never touches a back-up the user made", async () => {
    await post("/library/databases/backup");
    const mine = files()[0];
    for (let d = 1; d <= AUTO_KEEP + 3; d++) writeFileSync(path.join(home, "backups", `library auto 2026-01-${String(d).padStart(2, "0")}.sqlite`), "x");
    await get();
    expect(files()).toContain(mine);
    const autos = files().filter((f) => f.includes(" auto "));
    expect(autos).toHaveLength(AUTO_KEEP);
    expect(autos).not.toContain("library auto 2026-01-01.sqlite");
  });
});

describe("one window at a time does the automatic work, whatever browser it is in", () => {
  it("the first one has it until it lets go or is not heard of", async () => {
    const ask = async (id: string, more = {}) => (await post("/library/state/lease", { name: "autoUpload", id, ...more })).body.mine;
    expect(await ask("a")).toBe(true);
    expect(await ask("b")).toBe(false);
    expect(await ask("a")).toBe(true);
    await ask("a", { release: true });
    expect(await ask("b", { ms: 1 })).toBe(true);
    await new Promise((r) => setTimeout(r, 5));
    expect(await ask("a")).toBe(true);
  });
});
