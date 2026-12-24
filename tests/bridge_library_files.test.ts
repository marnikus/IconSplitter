// @vitest-environment node
// bridge_library_files.test.ts — the JSON files the app writes into the user's folders are in the database too
// (2026-12-24, user: "nothing in json files only"; tools/bridge/library/files.mjs, filesync.mjs;
// docs/current/sor/state-files.md). Real folders and a real SQLite file.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

interface Root { root: string; files: number; missing: number; gone: number; checkedAt: string | null; note: string | null }
let helper: StateHelper, dir: string, root: string;
const put = (rel: string, text: string) => { const file = path.join(root, rel); mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); return file; };
const status = async (): Promise<Root[]> => (await helper.post("/library/files/status")).roots as Root[];
const keep = (at = root) => helper.post("/library/files/keep", { root: at });
/** Until the helper has looked through the folder (again) and counts so many files. */
const holds = (files: number, more: Partial<Root> = {}) => vi.waitFor(async () => expect((await status()).find((r) => r.root === root)).toMatchObject({ files, checkedAt: expect.any(String), ...more }), { timeout: 5000 });

beforeEach(() => {
  helper = startStateHelper();
  dir = mkdtempSync(path.join(tmpdir(), "state-files-"));
  root = path.join(dir, "_split_output");
  mkdirSync(root);
  put("apple/apple_01.svg", "<svg/>");
  put("apple/apple_01.svg.json", '{"decision":"approved"}');
  put("apple/export/export.json", '{"v":1}');
});
afterEach(async () => { await helper.close(); vi.unstubAllGlobals(); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });

describe("a folder that is open in the app", () => {
  it("its own JSON files are kept — not other programs' files, not pictures", async () => {
    put("sheets/a/sheet.json", "{}"); put("sheets/a/metadata.json", "{}"); put("sheets/template.json", "{}");
    put("apple/apple_01.svg.usage.json", "{}"); put("apple/apple.png", "x"); put("apple/apple.json", '{"count":4}');
    put("_redraw_plan.json", "{}"); put("secrets.json", "{}"); put("package.json", "{}"); put("node_modules/x/sheet.json", "{}"); put(".git/sheet.json", "{}");
    expect(await keep()).toMatchObject({ ok: true });
    await holds(7, { missing: 0 });
  });

  it("a change, a new file and a removed one are followed while the helper runs", async () => {
    await keep();
    await holds(2);
    put("apple/apple_02.svg.json", "{}");
    await holds(3);
    rmSync(path.join(root, "apple/export/export.json"));
    await holds(2, { missing: 1 });
  });

  it("missing files are put back with the last text they had; a file that is there is never touched", async () => {
    await keep();
    await holds(2);
    const file = path.join(root, "apple/apple_01.svg.json");
    rmSync(file);
    await holds(1, { missing: 1 });
    writeFileSync(path.join(root, "apple/export/export.json"), '{"v":2}');
    expect(await helper.post("/library/files/restore", { root })).toMatchObject({ ok: true, restored: 1, roots: [{ files: 2, missing: 0, gone: 0 }] });
    expect(readFileSync(file, "utf8")).toBe('{"decision":"approved"}');
    expect(readFileSync(path.join(root, "apple/export/export.json"), "utf8")).toBe('{"v":2}');
    await holds(2, { missing: 0 });
  });

  it("files whose folder was removed stay in the database but are not put back: the folder was removed on purpose", async () => {
    await keep();
    await holds(2);
    rmSync(path.join(root, "apple"), { recursive: true });
    await holds(0, { missing: 0, gone: 2 });
    expect(await helper.post("/library/files/restore", { root })).toMatchObject({ restored: 0 });
    expect(existsSync(path.join(root, "apple"))).toBe(false);
  });

  it("a folder that is not there now (a drive taken out) loses nothing", async () => {
    await keep();
    await holds(2);
    await helper.restart();
    renameSync(root, `${root}-away`);
    await vi.waitFor(async () => expect((await status())[0]).toMatchObject({ files: 2, missing: 0, note: expect.stringMatching(/not there/) }), { timeout: 5000 });
  });

  it("a helper that starts again looks through its folders by itself", async () => {
    await keep();
    await holds(2);
    await helper.restart();
    put("apple/apple_03.svg.json", "{}");
    await holds(3);
  });
});

it("a damaged file of copies is put aside and made anew: the app's settings never wait for it", async () => {
  await helper.post("/library/state/put", { items: [{ key: "iconSplitter.svg.prompt.v1", text: "mine" }] });
  await keep();
  await holds(2);
  await helper.restart();
  const folder = path.join(helper.dir, "files");
  for (const f of readdirSync(folder)) rmSync(path.join(folder, f));
  writeFileSync(path.join(folder, "library.sqlite"), "this is no database, only some words of a damaged file ".repeat(40));
  expect(await helper.text("iconSplitter.svg.prompt.v1")).toBe("mine");
  await keep();
  await holds(2);
  expect(readdirSync(folder).some((f) => f.includes("damaged"))).toBe(true);
});

describe("what is not taken", () => {
  it("no path, a relative one, a missing folder, a whole drive", async () => {
    for (const bad of [undefined, "", "x\\y", path.join(dir, "none"), path.parse(dir).root]) expect((await helper.post("/library/files/keep", { root: bad })).reason).toEqual(expect.any(String));
    expect(await status()).toEqual([]);
  });
  it("a folder inside one that is kept already is not kept twice", async () => {
    await keep();
    await holds(2);
    expect(await keep(path.join(root, "apple"))).toMatchObject({ ok: true, root });
    expect(await status()).toHaveLength(1);
  });
  it("a file that is no JSON is not kept over the good copy", async () => {
    await keep();
    await holds(2);
    put("apple/apple_01.svg.json", '{"decision":');
    put("apple/apple_09.svg.json", "{}");
    await holds(3);
    rmSync(path.join(root, "apple/apple_01.svg.json"));
    await holds(2, { missing: 1 });
    await helper.post("/library/files/restore", { root });
    expect(readFileSync(path.join(root, "apple/apple_01.svg.json"), "utf8")).toBe('{"decision":"approved"}');
  });
});
