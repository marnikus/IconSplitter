// @vitest-environment node
// bridge_folder_read.test.ts — the helper reads a folder for the page (2026-12-26, tools/bridge/folder/;
// docs/current/sor/folder-reading.md). User: "it should be able read 1000 icons per second". The browser needs a call for
// every folder, size and file (~107,000 for the user's 38,033 files, 22–68 s); the helper answers them in a few requests —
// but only for a folder the page has shown it can write in: it makes a file there that the helper then finds.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { createFolderReader } from "../tools/bridge/folder/disk.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { handleFolder } from "../tools/bridge/folder/routes.mjs";
import { folderClient } from "../src/lib/diskclient";

let root: string;
const at = (rel: string) => path.join(root, rel);
function put(rel: string, text: string, mtimeMs = 1_793_576_411_940.7) {
  mkdirSync(path.dirname(at(rel)), { recursive: true });
  writeFileSync(at(rel), text);
  utimesSync(at(rel), mtimeMs / 1000, mtimeMs / 1000);
}
const proofName = () => `.check-${randomBytes(16).toString("hex")}.tmp`;
function proven(reader: { open: (p: string, proof: string) => Promise<{ ok: boolean; key?: string; reason?: string }> }) {
  const proof = proofName();
  writeFileSync(at(proof), "");
  return reader.open(root, proof).then((got) => { rmSync(at(proof)); return got; });
}

beforeEach(() => { root = mkdtempSync(path.join(os.tmpdir(), "folder-read-")); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

describe("a folder is opened only for a page that can write in it", () => {
  it("answers a key when the page's file is there, and none when it is not", async () => {
    const reader = createFolderReader();
    expect(await proven(reader)).toMatchObject({ ok: true });
    expect((await reader.open(root, proofName())).ok).toBe(false); // a folder of the same name somewhere else
  });

  it("refuses any other file as a proof: another name, one with content, an old one", async () => {
    const reader = createFolderReader({ now: () => Date.now() + 10 * 60_000 });
    put("notes.txt", "");
    expect((await createFolderReader().open(root, "notes.txt")).ok).toBe(false);
    expect((await createFolderReader().open(root, "../x.tmp")).ok).toBe(false);
    const full = proofName();
    writeFileSync(at(full), "x");
    expect((await createFolderReader().open(root, full)).ok).toBe(false);
    expect((await proven(reader)).ok).toBe(false);
  });

  it("knows no key it did not give", async () => {
    const reader = createFolderReader();
    await expect(reader.list("0".repeat(32))).rejects.toMatchObject({ status: 410 });
    await expect(reader.read("0".repeat(32), ["a.json"])).rejects.toMatchObject({ status: 410 });
  });
});

describe("listing", () => {
  it("names every folder and file with the size and the time the browser gives (whole milliseconds, cut)", async () => {
    put("a/x.svg", "<svg/>"); put("a/deep/y.svg.json", "{}", 1_793_576_411_002.2); put("z.png", "123");
    const reader = createFolderReader(), { key } = await proven(reader) as { key: string };
    const { dirs } = await reader.list(key);
    const byPath = new Map<string, unknown[]>(dirs);
    expect([...byPath.keys()].sort()).toEqual(["", "a", "a/deep"]);
    expect(byPath.get("")).toEqual(["a", -1, 0, "z.png", 3, 1_793_576_411_940]);
    expect(byPath.get("a/deep")).toEqual(["y.svg.json", 2, 1_793_576_411_002]);
  });

  it("only the asked folders, with everything in them", async () => {
    put("a/one/x.svg", "1"); put("a/one/export/export.json", "{}"); put("a/two/y.svg", "2");
    const reader = createFolderReader(), { key } = await proven(reader) as { key: string };
    const { dirs } = await reader.list(key, ["a/one", "a/gone", "../..", "C:/Windows"]);
    expect((dirs as [string, unknown[]][]).map((d) => d[0]).sort()).toEqual(["a/one", "a/one/export"]);
  });

  it("of asked folders, only the texts are asked for their size", async () => {
    put("a/x.svg", "12"); put("a/x.png", "picture");
    const reader = createFolderReader(), { key } = await proven(reader) as { key: string };
    expect((await reader.list(key, ["a"])).dirs).toEqual([["a", ["x.png", -2, 0, "x.svg", 2, 1_793_576_411_940]]]);
  });

  it("leaves out what the browser never shows a page", async () => {
    for (const n of ["desktop.ini", "Thumbs.db", "go.lnk", "site.url", "ok.svg"]) put(n, "x");
    const reader = createFolderReader(), { key } = await proven(reader) as { key: string };
    expect((await reader.list(key)).dirs[0][1].filter((v: unknown) => typeof v === "string")).toEqual(["ok.svg"]);
  });

  it("gives up on a folder with links in it: the page then reads it itself", async () => {
    const other = mkdtempSync(path.join(os.tmpdir(), "folder-other-"));
    try {
      writeFileSync(path.join(other, "hidden.json"), "{}");
      symlinkSync(other, at("link"), "junction");
      const reader = createFolderReader(), { key } = await proven(reader) as { key: string };
      await expect(reader.list(key)).rejects.toThrow(/link/);
      expect(await reader.read(key, ["link/hidden.json"])).toEqual([null]);
      expect((await reader.list(key, ["link"])).dirs).toEqual([]); // asked for by name it is not there
    } finally { rmSync(other, { recursive: true, force: true }); }
  });
});

describe("reading", () => {
  it("gives the asked texts as they are on the disk now", async () => {
    put("a.json", "one");
    const reader = createFolderReader(), { key } = await proven(reader) as { key: string };
    const text = async () => (await reader.read(key, ["a.json"]))[0].bytes.toString();
    expect(await text()).toBe("one");
    put("a.json", "two", 1_793_576_999_000); // the same size, another time
    expect(await text()).toBe("two");
  });

  it("gives JSON and SVG only, never what lies outside, and nothing for secrets", async () => {
    put("a.svg", "<svg/>"); put("b.png", "x"); put("secrets.json", "{}"); put("c.env", "x");
    const reader = createFolderReader(), { key } = await proven(reader) as { key: string };
    const outside = `../${path.basename(root)}/a.svg`;
    const got = await reader.read(key, ["a.svg", "b.png", "secrets.json", "c.env", outside, at("a.svg"), "gone.json"]);
    expect(got.map((g: unknown) => g !== null)).toEqual([true, false, false, false, false, false, false]);
  });
});

describe("over HTTP, with the page's own client", () => {
  let server: Server, base: string;
  beforeEach(async () => {
    const body = (req: AsyncIterable<Buffer>) => (async () => { let s = ""; for await (const c of req) s += c; return s; })();
    const json = (res: import("node:http").ServerResponse, status: number, value: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(value)); };
    server = createServer((req, res) => { void handleFolder(req, res, req.url, { readBody: body, json }); });
    await new Promise<void>((r) => { server.listen(0, "127.0.0.1", r); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(() => new Promise((r) => { server.close(r); }));

  it("opens, lists and reads; letters of every language arrive whole", async () => {
    put("á/ikona.svg.json", "{\"název\":\"žlutý kůň — 图标\"}"); put("b.svg", "<svg/>"); put("empty.json", "");
    const client = folderClient(base), proof = proofName();
    expect(await client.ready()).toBe(true);
    writeFileSync(at(proof), "");
    const key = await client.open(root, proof);
    rmSync(at(proof));
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    const list = await client.list(key!);
    expect(list?.map((d) => d[0]).sort()).toEqual(["", "á"]);
    const got = await client.read(key!, ["á/ikona.svg.json", "gone.svg", "b.svg", "empty.json"]);
    expect(got?.map((g) => (g === null ? null : new TextDecoder().decode(g.bytes)))).toEqual(["{\"název\":\"žlutý kůň — 图标\"}", null, "<svg/>", ""]);
    expect(got?.[2]).toMatchObject({ size: 6, mtime: Math.floor(statSync(at("b.svg")).mtimeMs) });
  });

  it("a connection the helper had closed fails once, not the scan", async () => {
    let asked = 0;
    const shaky = createServer((req, res) => { asked += 1; if (asked === 1) { req.socket.destroy(); return; } res.writeHead(403); res.end("{}"); });
    await new Promise<void>((r) => { shaky.listen(0, "127.0.0.1", r); });
    try { expect(await folderClient(`http://127.0.0.1:${(shaky.address() as AddressInfo).port}`).ready()).toBe(true); } finally { shaky.close(); }
    expect(asked).toBe(2);
  });

  it("a refusal, a key of an earlier helper and a helper that is away are all just \"no\"", async () => {
    const client = folderClient(base);
    expect(await client.open(root, proofName())).toBeNull();
    expect(await client.list("f".repeat(32))).toBeNull();
    expect(await client.read("f".repeat(32), ["a.json"])).toBeNull();
    expect(await folderClient("http://127.0.0.1:9").open(root, proofName())).toBeNull();
    expect(await folderClient("http://127.0.0.1:9").ready()).toBe(false);
    expect(existsSync(root)).toBe(true);
  });
});
