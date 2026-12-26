// @vitest-environment node
// The whole chain as the app uses it: files handed to the real helper → a real (hidden)
// Chrome → the stand-in Creative Market on this machine. Skipped only where no Chrome/Edge exists.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CREATIVE_NAMING } from "../tools/bridge/creativeweb/browser.mjs";
import type { CreativeRunView } from "../tools/bridge/creativeweb/run.mjs";
import { findBrowser } from "../tools/bridge/webdriver/browser.mjs";
import { serveFakeCreative } from "./fixtures/creativeweb/fakehttp";
import { createCreativeState, fakeProduct, FORM, type CreativeFlags } from "./fixtures/creativeweb/fakestate.mjs";

const root = mkdtempSync(path.join(tmpdir(), "creative-e2e-")), temp = path.join(root, "temp");
const site = createCreativeState();
let web: Server;
let helper: ChildProcess;
let base = "";

const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
const post = async (what: string, body: unknown) => {
  const res = await fetch(`${base}/creative-web/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() as Record<string, any> };
};
const give = async (name: string, size: number): Promise<string> =>
  (await (await fetch(`${base}/creative-web/file?name=${encodeURIComponent(name)}`, { method: "POST", body: new Uint8Array(size).fill(65) })).json()).file;
const look = async (runId: string): Promise<CreativeRunView> => (await (await fetch(`${base}/creative-web/progress?runId=${runId}`)).json()).run;

async function until(runId: string, test: (view: CreativeRunView) => boolean): Promise<CreativeRunView> {
  for (let i = 0; i < 1200; i += 1) {
    const view = await look(runId);
    if (test(view)) return view;
    await pause(25);
  }
  throw new Error(`the run did not get there: ${JSON.stringify(await look(runId))}`);
}

async function start(count: number, publish: boolean) {
  const products = [];
  for (let n = 1; n <= count; n += 1) products.push(fakeProduct(n, { files: { sale: await give(`food & pear-${n}.zip`, 3000 + n), previews: [await give(`food & pear-${n}.jpg`, 500 + n), await give(`food & pear-${n}_white.jpg`, 600 + n)] } }));
  return post("start", { products, form: FORM, publish });
}
const runToEnd = async (count: number, publish: boolean) => until((await start(count, publish)).body.runId, (view) => view.state === "ended");

function reset(flags: CreativeFlags = {}): void {
  Object.assign(site, { notes: [], files: [], drafts: [], published: [] });
  for (const key of Object.keys(site.flags)) delete (site.flags as Record<string, unknown>)[key];
  Object.assign(site.flags, flags);
}

async function startHelper(origin: string): Promise<string> {
  helper = spawn(process.execPath, [path.resolve("tools/bridge/server.mjs"), "--port", "0", "--no-update-watch"], {
    env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp, INKSCAPE_PATH: "/nonexistent", CREATIVE_WEB_ORIGIN: origin, CREATIVE_WEB_PROFILE: path.join(root, "profile"), CREATIVE_WEB_HEADLESS: "1", CREATIVE_WEB_POLL_MS: "20" },
    stdio: ["ignore", "pipe", "ignore"],
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("helper timeout")), 15_000);
    helper.stdout?.on("data", (chunk: Buffer) => {
      const match = /listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(chunk.toString());
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
}

describe.skipIf(!findBrowser(process.env, CREATIVE_NAMING).found)("the Creative Market run in a real browser", () => {
  beforeAll(async () => {
    mkdirSync(temp);
    const served = await serveFakeCreative(site);
    web = served.server;
    base = await startHelper(served.origin);
  }, 30_000);
  afterAll(async () => {
    await post("close", {}).catch(() => null);
    await pause(1500); // the hidden Chrome leaves and lets go of its profile
    helper?.kill();
    web?.close();
    try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ }
  });

  it("makes a draft per artboard, with its own files under their own names, and leaves none of them on the disk", async () => {
    reset();
    expect((await runToEnd(2, false)).result).toMatchObject({ ok: true, submitted: 2, products: [{ state: "draft", path: "/account/products/edit/1001", unknownTags: ["Harvest"] }, { state: "draft" }] });
    // They travel at the same time: which one arrives first is chance.
    expect([...site.files].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { kind: "gallery", name: "food & pear-1.jpg", size: 501 }, { kind: "gallery", name: "food & pear-1_white.jpg", size: 601 }, { kind: "sale", name: "food & pear-1.zip", size: 3001 },
      { kind: "gallery", name: "food & pear-2.jpg", size: 502 }, { kind: "gallery", name: "food & pear-2_white.jpg", size: 602 }, { kind: "sale", name: "food & pear-2.zip", size: 3002 },
    ].sort((a, b) => a.name.localeCompare(b.name)));
    expect(site.drafts[1]).toMatchObject({
      category: "Icons", subcategory: "Outline", title: "Healthy food icons 2", ai: false, tags: ["icons", "vector", "banana"], sale: "food & pear-2.zip", gallery: ["food & pear-2.jpg", "food & pear-2_white.jpg"],
      text: "Concepts of healthy natural nutrition. Basket apple banana pear & lemon\nIncluded files: SVG, EPS and JPG in one ZIP.", values: { Dimensions: "5500x3000", DPI: "72" },
      prices: { Personal: "14", Commercial: "17", "Extended Commercial": "56" }, properties: ["Layered", "Dimensions", "DPI", "Vector"],
    });
    expect(readdirSync(temp).filter((name) => name.startsWith("creative-market-files-"))).toEqual([]);
  }, 60_000);

  it("publishes, types the description when a paste is not taken, and waits for the person at a question", async () => {
    reset({ noPaste: true, ask: "Ready to sell?", pictureTakes: 700 });
    expect((await runToEnd(1, true)).result).toMatchObject({ ok: true, products: [{ state: "published" }], asked: [{ text: "Ready to sell?" }] });
    expect([site.published[0].text.includes("pear & lemon Included files: SVG"), site.published[0].gallery]).toEqual([true, ["food & pear-1.jpg", "food & pear-1_white.jpg"]]);
  }, 60_000);

  it("waits for the sign-in, takes no second run or file meanwhile, and stops on Cancel", async () => {
    reset({ signedOutLoads: 99 });
    const { body } = await start(1, false);
    await until(body.runId, (view) => view.progress?.phase === "sign-in");
    expect((await fetch(`${base}/creative-web/file?name=a.zip`, { method: "POST", body: "a" })).status).toBe(409);
    expect((await post("cancel", { runId: body.runId })).body.cancelled).toBe(true);
    expect((await until(body.runId, (view) => view.state === "ended")).result).toMatchObject({ ok: false, code: "cancelled", submitted: 0, products: [] });
  }, 40_000);

  it("is named in the helper's health, and refuses an empty request or file", async () => {
    expect((await (await fetch(`${base}/health`)).json()).creativeWeb).toMatchObject({ ready: true, browser: "found" });
    expect(await post("start", {})).toMatchObject({ status: 400, body: { code: "bad-request" } });
    expect((await fetch(`${base}/creative-web/file?name=a.zip`, { method: "POST", body: "" })).status).toBe(400);
  });
});
