// @vitest-environment node
// bridge_folder_save.test.ts — the helper replaces decision files for the page (2026-12-26, tools/bridge/folder/save.mjs;
// docs/current/sor/folder-saving.md). User: "why saving review decisions take several minutes?": the browser needs ~205 ms
// for one file, 1,516 took 5 min 11 s. The helper does the same in under a second — only for a folder the page has shown
// it can write in, only an icon's own record that is there already, and a file is always whole: the old one or the new one.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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

let base: string, root: string, key: string;
type Saved = "saved" | "none" | "nowhere" | "no";
let reader: { open: (p: string, proof: string) => Promise<{ key: string }>; replace: (key: string, files: unknown[], make?: boolean) => Promise<Saved[]> };
const at = (rel: string) => path.join(root, rel);
const put = (rel: string, text: string) => { mkdirSync(path.dirname(at(rel)), { recursive: true }); writeFileSync(at(rel), text); };
const save = (...files: Array<[string, unknown]>) => reader.replace(key, files.map(([p, text]) => ({ path: p, text })));
const make = (...files: Array<[string, unknown]>) => reader.replace(key, files.map(([p, text]) => ({ path: p, text })), true);

beforeEach(async () => {
  base = mkdtempSync(path.join(os.tmpdir(), "folder-save-")); root = path.join(base, "root"); mkdirSync(root);
  put("a/x_AI.svg.json", '{"review":"pending"}'); put("a/y_AI.svg.json", '{"n":1}'); put("a/x_AI.svg", "<svg/>"); put("a/export/export.json", "{}");
  reader = createFolderReader();
  const proof = `.check-${randomBytes(16).toString("hex")}.tmp`;
  writeFileSync(at(proof), "");
  key = (await reader.open(root, proof)).key;
  rmSync(at(proof));
});
afterEach(() => { rmSync(base, { recursive: true, force: true }); });

describe("decision files replaced by the helper", () => {
  it("replaces every asked file as a whole and leaves no copy behind", async () => {
    expect(await save(["a/x_AI.svg.json", '{"review":"approved","word":"kůň"}'], ["a/y_AI.svg.json", '{"n":2}'])).toEqual(["saved", "saved"]);
    expect(readFileSync(at("a/x_AI.svg.json"), "utf8")).toBe('{"review":"approved","word":"kůň"}');
    expect(readFileSync(at("a/y_AI.svg.json"), "utf8")).toBe('{"n":2}');
    expect(readdirSync(at("a")).sort()).toEqual(["export", "x_AI.svg", "x_AI.svg.json", "y_AI.svg.json"]);
  });

  it("makes no new file unasked: it says that the file is missing, or its folder too", async () => {
    expect(await save(["a/new_AI.svg.json", "{}"], ["gone/x_AI.svg.json", "{}"])).toEqual(["none", "nowhere"]);
    expect(existsSync(at("a/new_AI.svg.json"))).toBe(false);
    expect(existsSync(at("gone"))).toBe(false);
  });

  it("asked to, it makes an icon's first record in a folder that is there — and nothing else", async () => {
    expect(await make(["a/new_AI.svg.json", '{"n":3}'], ["a/y_AI.svg.json", '{"n":4}'], ["gone/x_AI.svg.json", "{}"], ["a/new.svg", "{}"], ["a/half_AI.svg.json", '{"a":'], ["../out.svg.json", "{}"]))
      .toEqual(["saved", "saved", "nowhere", "no", "no", "no"]);
    expect(readFileSync(at("a/new_AI.svg.json"), "utf8")).toBe('{"n":3}');
    expect(readFileSync(at("a/y_AI.svg.json"), "utf8")).toBe('{"n":4}');
    expect(readdirSync(at("a")).sort()).toEqual(["export", "new_AI.svg.json", "x_AI.svg", "x_AI.svg.json", "y_AI.svg.json"]);
    expect(existsSync(at("gone"))).toBe(false);
    expect(existsSync(path.join(base, "out.svg.json"))).toBe(false);
  });

  it("writes nothing but an icon's own record, and only inside the folder", async () => {
    writeFileSync(path.join(base, "z.svg.json"), "{}");
    expect(await save(["a/x_AI.svg", "{}"], ["a/export/export.json", '{"a":1}'], ["../z.svg.json", '{"a":1}'], [path.join(base, "z.svg.json"), '{"a":1}'], ["a\\y_AI.svg.json", '{"a":1}'])).toEqual(["no", "no", "no", "no", "no"]);
    expect(readFileSync(at("a/x_AI.svg"), "utf8")).toBe("<svg/>");
    expect(readFileSync(at("a/export/export.json"), "utf8")).toBe("{}");
    expect(readFileSync(path.join(base, "z.svg.json"), "utf8")).toBe("{}");
  });

  it("refuses what is no record at all; the old file stays", async () => {
    expect(await save(["a/x_AI.svg.json", '{"half":'], ["a/y_AI.svg.json", "[]"], ["a/y_AI.svg.json", 5])).toEqual(["no", "no", "no"]);
    expect(readFileSync(at("a/x_AI.svg.json"), "utf8")).toBe('{"review":"pending"}');
    expect(readFileSync(at("a/y_AI.svg.json"), "utf8")).toBe('{"n":1}');
  });

  it("follows no link that leads out of the folder", async () => {
    mkdirSync(path.join(base, "out")); writeFileSync(path.join(base, "out", "x.svg.json"), "{}");
    symlinkSync(path.join(base, "out"), at("link"), "junction");
    expect(await save(["link/x.svg.json", '{"a":1}'])).toEqual(["no"]);
    expect(readFileSync(path.join(base, "out", "x.svg.json"), "utf8")).toBe("{}");
  });

  it("knows no key it did not give", async () => {
    await expect(reader.replace("0".repeat(32), [])).rejects.toMatchObject({ status: 410 });
  });
});

describe("over the helper's HTTP", () => {
  let server: Server, url: string;
  beforeEach(async () => {
    const readBody = async (req: AsyncIterable<Buffer>) => { const parts: Buffer[] = []; for await (const c of req) parts.push(c); return Buffer.concat(parts).toString("utf8"); };
    const json = (res: { writeHead: (s: number, h: object) => void; end: (b: string) => void }, status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    server = createServer((req, res) => { void handleFolder(req, res, req.url!, { readBody, json }); });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(() => new Promise((done) => { server.closeAllConnections(); server.close(done); }));

  it("the page's client hears what became of each file; no answer is null", async () => {
    const client = folderClient(url), proof = `.check-${randomBytes(16).toString("hex")}.tmp`;
    writeFileSync(at(proof), "");
    const own = await client.open(root, proof);
    expect(await client.replace(own!, [{ path: "a/x_AI.svg.json", text: '{"a":1}' }, { path: "a/none.svg.json", text: "{}" }])).toEqual(["saved", "none"]);
    expect(await client.replace(own!, [{ path: "a/none.svg.json", text: "{}" }], true)).toEqual(["saved"]);
    expect(await client.replace("0".repeat(32), [{ path: "a/x_AI.svg.json", text: '{"a":2}' }])).toBeNull();
    expect(readFileSync(at("a/x_AI.svg.json"), "utf8")).toBe('{"a":1}');
  });
});
