// @vitest-environment node
// bridge_preview_cache.test.ts — pictures and scans the app can make again (2026-12-24, tools/bridge/library/cache.mjs;
// docs/current/sor/state-database.md): out of the browser, and out of the library database and its back-ups too.
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { createDatabases } from "../tools/bridge/library/databases.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { closeLibraries, handleLibrary } from "../tools/bridge/library/routes.mjs";

let dir = "";
let dbs: unknown;
const file = () => path.join(dir, "cache", "previews.sqlite");
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "library-cache-"));
  dbs = createDatabases({ defaultFile: path.join(dir, "library.sqlite"), settings: path.join(dir, "databases.json") });
});
afterEach(async () => { await closeLibraries(); rmSync(dir, { recursive: true, force: true }); });

async function post(url: string, body: unknown = {}): Promise<{ status: number; body: Record<string, unknown> }> {
  let out = { status: 0, body: {} as Record<string, unknown> };
  await handleLibrary({ method: "POST" }, {}, url, { readBody: async () => JSON.stringify(body), json: (_r: unknown, status: number, value: Record<string, unknown>) => { out = { status, body: value }; return 0; }, databases: dbs });
  return out;
}

describe("the cache beside the database", () => {
  it("puts, reads by name or by the start of a name, and removes", async () => {
    await post("/library/cache/put", { store: "previews", key: "A::1", text: '{"n":1}' });
    await post("/library/cache/put", { store: "previews", key: "A::2", text: '{"n":2}' });
    await post("/library/cache/put", { store: "previews", key: "B::1", text: '{"n":3}' });
    await post("/library/cache/put", { store: "scans", key: "A::1", text: '{"n":4}' });
    expect((await post("/library/cache/get", { store: "previews", key: "A::1" })).body.text).toBe('{"n":1}');
    expect((await post("/library/cache/get", { store: "previews", key: "none" })).body.text).toBeNull();
    expect((await post("/library/cache/list", { store: "previews", prefix: "A::" })).body.texts).toEqual(['{"n":1}', '{"n":2}']);
    expect((await post("/library/cache/remove", { store: "previews", prefix: "A::" })).body.removed).toBe(2);
    expect((await post("/library/cache/list", { store: "previews", prefix: "" })).body.texts).toEqual(['{"n":3}']);
    expect((await post("/library/cache/get", { store: "scans", key: "A::1" })).body.text).toBe('{"n":4}');
  });

  it("a name with % or _ is a name, not a pattern", async () => {
    await post("/library/cache/put", { store: "previews", key: "a_b::1", text: "1" });
    await post("/library/cache/put", { store: "previews", key: "axb::1", text: "2" });
    expect((await post("/library/cache/list", { store: "previews", prefix: "a_b::" })).body.texts).toEqual(["1"]);
  });

  it("lives in its own file, which the list of databases does not show", async () => {
    await post("/library/cache/put", { store: "previews", key: "k", text: "x" });
    expect(existsSync(file())).toBe(true);
    const listed = (await post("/library/databases/forget", { path: path.join(dir, "elsewhere", "none.sqlite") })).body.databases as Array<{ path: string }>;
    expect(listed.map((d) => d.path)).toEqual([path.join(dir, "library.sqlite")]);
  });

  it("a damaged cache file is made anew — it holds nothing that cannot be made again", async () => {
    await post("/library/cache/put", { store: "previews", key: "k", text: "x" });
    await closeLibraries();
    for (const end of ["", "-wal", "-shm"]) rmSync(file() + end, { force: true });
    writeFileSync(file(), "this is not a database, it is a text that is long enough to look at".repeat(40));
    expect((await post("/library/cache/get", { store: "previews", key: "k" })).body.text).toBeNull();
    await post("/library/cache/put", { store: "previews", key: "k", text: "y" });
    expect((await post("/library/cache/get", { store: "previews", key: "k" })).body.text).toBe("y");
  });
});
