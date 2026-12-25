// Uploading to 123RF over FTP (2026-12-25, user: "implement the … ftp upload", with a picture of 123RF's upload page:
// ftp.123rf.com, the user name, the password of 123RF.com; vectors need EPS + JPG, SVG may go too). What is told before
// anything is sent, when a run stops, and what is left to do on the website. The real wire: tests/bridge_ftps.test.ts.
import { describe, expect, it } from "vitest";
import type { BridgeUploadResult } from "../src/lib/stockupload/bridgeclient";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { ADOBE_STOCK_PRESET, DEFAULT_STOCK_STATE, SHUTTERSTOCK_PRESET, parseStockPresetState } from "../src/lib/stockupload/presets";
import { RF123_FORMATS, RF123_PRESET, RF123_QUOTA_BYTES, rf123AfterRun, rf123StopReason } from "../src/lib/stockupload/rf123";
import type { ExportedItem, StockFormatFlags, StockFtpPreset } from "../src/lib/stockupload/types";
import { STOCK_PRESETS_KEY, loadStockPresetState } from "../src/stockupload/presetstore";
import { executeStockUploadBatch } from "../src/stockupload/runupload";
import { readKey, writeKey } from "../src/state/safestorage";
import { folderOf, packages } from "./helpers/factoryitems";

const ITEMS = packages("line", 3);
const planOf = (items: ExportedItem[], target: StockFtpPreset = RF123_PRESET, formats: StockFormatFlags = RF123_FORMATS) =>
  buildStockUploadPlan({ items, checkedIds: items.map((i) => i.id), presets: [target], checkedTargets: [target.id], formats });
const warningsOf = (items: ExportedItem[], target?: StockFtpPreset, formats?: StockFormatFlags) => planOf(items, target, formats).warnings.join("\n");
const no = (code: string, reason: string) => ({ ok: false, code, reason, serverCertSha256: null }) as BridgeUploadResult;

async function run(target: StockFtpPreset, answers: BridgeUploadResult[], randomize = false) {
  const sent: string[] = [], results: string[] = [];
  const out = await executeStockUploadBatch(planOf(ITEMS, target), {
    root: folderOf(ITEMS) as never, bridgeUrl: "http://127.0.0.1:1", signal: new AbortController().signal, gettyWebRandomBatches: randomize,
    loadCreds: async () => ({ username: "u", password: "p" }), closeSessionFn: async () => undefined,
    onTaskResult: (_task, res) => { results.push(res.ok ? "ok" : res.reason); },
    uploadFn: async (input) => { sent.push(input.fileName); return answers.shift() ?? { ok: true, bytes: 1 }; },
  });
  return { sent, results, out };
}

describe("the 123RF stock", () => {
  it("has the address of 123RF's own page and asks for encryption first", () => {
    expect(RF123_PRESET).toMatchObject({ id: "123rf", name: "123RF", template: "123rf", protocol: "ftps-explicit", host: "ftp.123rf.com", port: 21, remoteDir: "/vector", tlsPolicy: "strict" });
  });

  it("appears for a user whose saved stocks do not have it, and changes nothing else", () => {
    const old = { ...DEFAULT_STOCK_STATE, presets: [SHUTTERSTOCK_PRESET, ADOBE_STOCK_PRESET], checkedTargets: ["adobe-stock"], formats: { raster: false, svg: false, eps: true, zip: false }, targetOptions: undefined };
    const now = parseStockPresetState(JSON.stringify(old));
    expect(now.presets.find((p) => p.id === "123rf")).toEqual(RF123_PRESET);
    expect(now.checkedTargets).toEqual(["adobe-stock"]);
    expect(now.formats).toEqual(old.formats);
  });

  it("puts the files into 123RF's folder “vector”, also where “/” was saved before; any other folder stays the user's", () => {
    const dirOf = (remoteDir: string) => {
      writeKey(STOCK_PRESETS_KEY, JSON.stringify({ ...DEFAULT_STOCK_STATE, presets: [{ ...SHUTTERSTOCK_PRESET, remoteDir: "/" }, { ...RF123_PRESET, remoteDir, tlsPolicy: "accept-self-signed" }] }));
      return loadStockPresetState().presets;
    };
    const now = dirOf("/");
    expect(now.find((p) => p.id === "123rf")).toEqual({ ...RF123_PRESET, remoteDir: "/vector", tlsPolicy: "accept-self-signed" });
    expect(now.find((p) => p.id === "shutterstock")!.remoteDir).toBe("/");
    expect(readKey(STOCK_PRESETS_KEY)).toContain('"remoteDir":"/vector"'); // saved so, not only shown
    expect(dirOf("/ai_image").find((p) => p.id === "123rf")!.remoteDir).toBe("/ai_image");
  });

  it("sends JPG + EPS on its own, also when the other stocks get the EPS only; the user's own choice wins", () => {
    const old = { ...DEFAULT_STOCK_STATE, formats: { raster: false, svg: false, eps: true, zip: false }, targetOptions: {} };
    expect(parseStockPresetState(JSON.stringify(old)).targetOptions).toEqual({ "123rf": { formats: { raster: true, svg: false, eps: true, zip: false }, combineTitleDescription: false } });
    const own = { formats: { raster: true, svg: true, eps: true, zip: false }, combineTitleDescription: true };
    expect(parseStockPresetState(JSON.stringify({ ...old, targetOptions: { "123rf": own } })).targetOptions).toEqual({ "123rf": own });
  });
});

describe("what 123RF wants, said before anything is sent", () => {
  it("names the category for AI images, for 123RF only", () => {
    expect(warningsOf(ITEMS)).toMatch(/only in its category “Ai Generated Images”/);
    expect(warningsOf(ITEMS, ADOBE_STOCK_PRESET)).not.toMatch(/123RF/);
  });

  it("counts the icons that miss their JPG or EPS; a PNG is not a JPG", () => {
    expect(warningsOf(ITEMS)).not.toMatch(/both an EPS and a JPG/);
    const png = packages("png", 1).map((i) => ({ ...i, files: { ...i.files, raster: { ...i.files.raster!, fileName: "Nice_png-0.png", ext: "png" as const } } }));
    const items = [...ITEMS, ...packages("nojpg", 1, { jpg: false }), ...packages("noeps", 1, { eps: false }), ...png];
    expect(warningsOf(items)).toMatch(/^3 icon\(s\) go without both an EPS and a JPG/m);
    expect(warningsOf(ITEMS, RF123_PRESET, { ...RF123_FORMATS, raster: false })).toMatch(/^3 icon\(s\)/m);
  });

  it("warns above the 4 GB its folder holds, not at it", () => {
    const sized = (bytes: number) => packages("big", 1).map((i) => ({ ...i, files: { ...i.files, raster: { ...i.files.raster!, bytes: bytes - 100 } } }));
    expect(warningsOf(sized(RF123_QUOTA_BYTES))).not.toMatch(/4 GB/);
    expect(warningsOf(sized(RF123_QUOTA_BYTES + 1))).toMatch(/holds 4 GB/);
  });

  it("says that a ZIP is not taken, that the folder “free” gives the files away, and that “/” is not the folder for vectors", () => {
    expect(warningsOf(ITEMS, RF123_PRESET, { ...RF123_FORMATS, zip: true })).toMatch(/no ZIP/);
    expect(warningsOf(ITEMS, { ...RF123_PRESET, remoteDir: "/Free" })).toMatch(/free of charge/);
    expect(warningsOf(ITEMS, { ...RF123_PRESET, remoteDir: "/" })).toMatch(/not into its folder “vector”/);
    expect(warningsOf(ITEMS)).not.toMatch(/no ZIP|free of charge|not into its folder/);
  });
});

describe("a run to 123RF", () => {
  it("keeps the two files of an icon under one name when the batches are random", async () => {
    const { sent } = await run(RF123_PRESET, [], true);
    expect(sent).toHaveLength(6);
    expect(sent[0]).toMatch(/^0001-/);
    const stems = sent.map((n) => n.replace(/\.(jpg|eps)$/, ""));
    for (const k of [0, 2, 4]) expect(stems[k]).toBe(stems[k + 1]);
    expect(new Set(stems).size).toBe(3);
  });

  it.each([
    ["ftp", "STOR rejected: 552 Exceeded storage allocation", /folder is full/],
    ["ftp", "transfer did not complete cleanly: 552-Quota\n552 full", /folder is full/],
    ["ftp", "STOR rejected: 550 Disk quota exceeded", /folder is full/],
    ["no-tls", "AUTH TLS refused: 500 not understood", /encrypted connection/],
    ["cert", "TLS handshake failed", /encrypted connection/],
    ["auth", "login rejected (530)", /sign-in/],
    ["ftp", "CWD /vector failed: 550 No such directory", /did not open its folder “\/vector”/],
  ])("%s, %s: the rest is not tried, and every file is told why", async (code, reason, why) => {
    const { sent, results, out } = await run(RF123_PRESET, [{ ok: true, bytes: 1 }, no(code, reason)]);
    expect(sent).toHaveLength(2);
    expect(out).toMatchObject({ uploadedFiles: 1, failedFiles: 5, cancelled: false });
    expect(results).toHaveLength(6);
    for (const r of results.slice(1)) expect(r).toMatch(why);
    expect(results[2]).toMatch(/^not sent/);
  });

  it("goes on after one refused file, and never stops another stock", async () => {
    expect((await run(RF123_PRESET, [no("ftp", "STOR rejected: 553 name not allowed")])).sent).toHaveLength(6);
    expect((await run(SHUTTERSTOCK_PRESET, [no("ftp", "STOR rejected: 552 full")])).sent).toHaveLength(6);
    expect(rf123StopReason(SHUTTERSTOCK_PRESET, { code: "auth", reason: "login rejected (530)" })).toBeNull();
  });

  it("sends a file once more when the plain FTP line breaks", async () => {
    const { sent, out } = await run({ ...RF123_PRESET, protocol: "ftp" }, [no("network", "read ECONNRESET")]);
    expect(sent).toHaveLength(7);
    expect(sent[1]).toBe(sent[0]);
    expect(out).toMatchObject({ uploadedFiles: 6, failedFiles: 0 });
  });

  it("ends with what is left to do on the website, when something arrived", () => {
    expect(rf123AfterRun(RF123_PRESET, 4)).toMatch(/Upload via FTP/);
    expect(rf123AfterRun(RF123_PRESET, 0)).toBe("");
    expect(rf123AfterRun(SHUTTERSTOCK_PRESET, 4)).toBe("");
  });
});
