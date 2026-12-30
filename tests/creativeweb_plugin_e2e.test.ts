// @vitest-environment node
// The whole chain through the plugin (user, 2026-12-30): files handed to the real helper → the plugin in a real (hidden)
// Chrome, loaded from the folder the helper wrote → the stand-in Creative Market. Skipped only where no Chrome/Edge exists.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CREATIVE_NAMING } from "../tools/bridge/creativeweb/browser.mjs";
import { PLUGIN_ID, PLUGIN_ORIGIN } from "../tools/bridge/creativeweb/pluginfiles.mjs";
import type { CreativeRunView } from "../tools/bridge/creativeweb/run.mjs";
import { findBrowser } from "../tools/bridge/webdriver/browser.mjs";
import { serveFakeCreative } from "./fixtures/creativeweb/fakehttp";
import { createCreativeState, fakeProduct, FORM, type CreativeFlags } from "./fixtures/creativeweb/fakestate.mjs";
import { chromeWithPlugin, type PluginChrome } from "./helpers/pluginchrome";

const root = mkdtempSync(path.join(tmpdir(), "creative-plugin-")), folder = path.join(root, "chrome-plugin"), site = createCreativeState();
let web: Server, helper: ChildProcess, chrome: PluginChrome, base = "", said = "";

const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
const post = async (what: string, body: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(`${base}/creative-web/${what}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() as Record<string, any> };
};
const status = async (wait = false) => (await fetch(`${base}/creative-web/plugin/status${wait ? "?wait=1" : ""}`)).json() as Promise<{ state: string; folder: string }>;
const give = async (name: string, size: number): Promise<string> =>
  (await (await fetch(`${base}/creative-web/file?name=${encodeURIComponent(name)}`, { method: "POST", body: new Uint8Array(size).fill(65) })).json()).file;

async function until(runId: string, test: (view: CreativeRunView) => boolean): Promise<CreativeRunView> {
  let view: CreativeRunView | null = null;
  for (const end = Date.now() + 100_000; Date.now() < end; await pause(25)) {
    view = (await (await fetch(`${base}/creative-web/progress?runId=${runId}`)).json()).run as CreativeRunView;
    if (test(view)) return view;
  }
  throw new Error(`the run did not get there: ${JSON.stringify(view)}`);
}

async function start(count: number, publish: boolean, zip = 3000) {
  const products = [];
  for (let n = 1; n <= count; n += 1) products.push(fakeProduct(n, { files: { sale: await give(`food & pear-${n}.zip`, zip + n), previews: [await give(`food-${n}.jpg`, 500 + n), await give(`food-${n}_white.jpg`, 600 + n)] } }));
  return (await post("start", { products, form: FORM, publish, by: "plugin" })).body.runId as string;
}
const ended = (view: CreativeRunView) => view.state === "ended";

/** Also ends a run that a case before left behind: one slow case must not fail the others too. */
async function reset(flags: CreativeFlags = {}): Promise<void> {
  const left = (await (await fetch(`${base}/creative-web/progress`)).json()).run as CreativeRunView | null;
  if (left?.state === "running") { await post("cancel", { runId: left.runId }); await until(left.runId, ended); }
  Object.assign(site, { notes: [], files: [], drafts: [], published: [] });
  for (const key of Object.keys(site.flags)) delete (site.flags as Record<string, unknown>)[key];
  Object.assign(site.flags, flags);
}

async function startHelper(origin: string): Promise<string> {
  const temp = path.join(root, "temp");
  mkdirSync(temp, { recursive: true });
  helper = spawn(process.execPath, [path.resolve("tools/bridge/server.mjs"), "--port", "0", "--no-update-watch"], {
    env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp, INKSCAPE_PATH: "/nonexistent", CREATIVE_WEB_ORIGIN: origin, CREATIVE_PLUGIN_DIR: folder, CREATIVE_WEB_POLL_MS: "100" },
    stdio: ["ignore", "pipe", "ignore"],
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("helper timeout")), 15_000);
    helper.stdout?.on("data", (chunk: Buffer) => {
      said += chunk.toString();
      const match = /listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(said);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
}

const browser = findBrowser(process.env, CREATIVE_NAMING);
describe.skipIf(!browser.found)("Creative Market through the plugin in a real browser", () => {
  beforeAll(async () => {
    const served = await serveFakeCreative(site);
    web = served.server;
    base = await startHelper(served.origin);
  }, 30_000);
  afterAll(async () => {
    await chrome?.stop();
    helper?.kill();
    web?.close();
    try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ }
  }, 20_000);

  it("the helper writes the plugin's folder; Chrome takes it; an older one renews itself, and the helper knows that it is there", async () => {
    expect(await status()).toEqual({ ok: true, state: "away", folder });
    expect(existsSync(path.join(folder, "manifest.json"))).toBe(true);
    const config = path.join(folder, "config.js"), mark = /"build":"(\w+)"/.exec(readFileSync(config, "utf8"))![1];
    writeFileSync(config, readFileSync(config, "utf8").replace(mark, "0123456789abcdef"));
    chrome = await chromeWithPlugin(browser.path!, folder);
    expect(chrome.id).toBe(PLUGIN_ID);
    expect(await status(true)).toMatchObject({ state: "here" });
  }, 40_000);

  it("makes a product per artboard, with its own files under their own names, also large ones", async () => {
    await reset();
    const { result } = await until(await start(2, true, 7_000_000), ended);
    expect(result).toMatchObject({ ok: true, submitted: 2, products: [{ state: "published", unknownTags: ["Harvest"] }, { state: "published" }] });
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
    expect([...site.files].sort(byName)).toEqual([1, 2].flatMap((n) => [
      { kind: "gallery", name: `food-${n}.jpg`, size: 500 + n }, { kind: "gallery", name: `food-${n}_white.jpg`, size: 600 + n }, { kind: "sale", name: `food & pear-${n}.zip`, size: 7_000_000 + n },
    ]).sort(byName));
    expect(site.published[1]).toMatchObject({
      category: "Icons", subcategory: "Outline", title: "Healthy food icons 2", ai: false, tags: ["icons", "vector", "banana"], sale: "food & pear-2.zip", gallery: ["food-2.jpg", "food-2_white.jpg"],
      text: "Concepts of healthy natural nutrition. Basket apple banana pear & lemon\nIncluded files: SVG, EPS and JPG in one ZIP.",
      prices: { Personal: "14", Commercial: "17", "Extended Commercial": "56" }, properties: ["Layered", "Dimensions", "DPI", "Vector"],
    });
  }, 120_000);

  it("types when a paste is not taken, waits for the person at a question, and saves a draft in the same window", async () => {
    await reset({ noPaste: true, ask: "Ready to sell?" });
    expect((await until(await start(1, true), ended)).result).toMatchObject({ ok: true, products: [{ state: "published" }], asked: [{ text: "Ready to sell?" }] });
    await reset({ noPaste: true });
    expect((await until(await start(1, false), ended)).result).toMatchObject({ ok: true, products: [{ state: "draft", path: expect.stringContaining("/account/products/edit/") }] });
    expect(site.drafts[0].text).toContain("pear & lemon Included files: SVG");
    const { targetInfos } = await chrome.send("Target.getTargets");
    expect(targetInfos.filter((t: { type: string; url: string }) => t.type === "page" && t.url.includes("/account/products"))).toHaveLength(1);
  }, 120_000);

  it("works on behind another tab: Chrome slows such a page's clocks, the plugin's own do not slow down", async () => {
    await reset();
    const runId = await start(1, true);
    await until(runId, (view) => view.progress?.phase === "tags" || ended(view)); // it has learnt by now how fast the tags come
    const { targetId } = await chrome.send("Target.createTarget", { url: "about:blank" });
    const { result } = await until(runId, ended);
    expect(result).toMatchObject({ ok: true, products: [{ state: "published", unknownTags: ["Harvest"] }] });
    await chrome.send("Target.closeTarget", { targetId });
  }, 120_000);

  it("waits for the sign-in and stops on Cancel; a window closed by hand ends the run, and the next one opens another", async () => {
    await reset({ signedOutLoads: 99 });
    const waiting = await start(1, false);
    await until(waiting, (view) => view.progress?.phase === "sign-in");
    expect((await post("cancel", { runId: waiting })).body.cancelled).toBe(true);
    expect((await until(waiting, ended)).result).toMatchObject({ ok: false, code: "cancelled", products: [] });

    const closed = await start(1, false);
    await until(closed, (view) => view.progress?.phase === "sign-in");
    const { targetInfos } = await chrome.send("Target.getTargets");
    for (const t of targetInfos) if (t.type === "page" && t.url.includes("/account/products")) await chrome.send("Target.closeTarget", { targetId: t.targetId });
    expect((await until(closed, ended)).result).toMatchObject({ ok: false, code: "browser", reason: expect.stringMatching(/window was closed/) });
    await reset();
    expect((await until(await start(1, false), ended)).result).toMatchObject({ ok: true, products: [{ state: "draft" }] });
  }, 120_000);

  it("only the plugin may ask for tasks and files, and it may ask for nothing else; its questions are no work and no log lines", async () => {
    expect(said).toContain("/creative-web/start");
    expect(said).not.toMatch(/plugin\/ask|food-|food & pear/); // it asked all the time until now
    expect([(await post("plugin/ask", { who: "x" })).status, (await post("plugin/ask", { who: "x" }, { origin: "http://127.0.0.1:5173" })).status, (await post("plugin/file", { word: "x" }, { origin: "null" })).status]).toEqual([403, 403, 403]);
    expect((await fetch(`${base}/library/status`, { headers: { origin: PLUGIN_ORIGIN } })).status).toBe(403);
    expect((await fetch(`${base}/health`, { headers: { origin: "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } })).status).toBe(403);
  });

  it("an older plugin is told to renew itself, and is not given any work", async () => {
    const res = await post("plugin/ask", { who: "old", build: "0000" }, { origin: PLUGIN_ORIGIN });
    expect(res.body).toEqual({ renew: true });
    expect(readFileSync(path.join(folder, "config.js"), "utf8")).toContain(base);
  });
});
