// @vitest-environment node
// The whole chain as the app uses it: the real helper → a real (hidden) Chrome →
// the stand-in Adobe site on this machine. Proves every step can be reached and
// pressed in a browser: sign-in, Select All, answers, titles, Save, Submit, both
// pop-ups, the next round, Cancel. Skipped only where no Chrome/Edge exists.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ADOBE_NAMING, openAdobeBrowser } from "../tools/bridge/adobeweb/browser.mjs";
import type { AdobeRunView } from "../tools/bridge/adobeweb/run.mjs";
import { openPage } from "../tools/bridge/gettyweb/session.mjs";
import { findBrowser } from "../tools/bridge/webdriver/browser.mjs";
import { openCdp } from "../tools/bridge/webdriver/cdp.mjs";
import { createFakeState, fakeDeclinedFiles, fakeFile, fakeFiles, type FakeState } from "./fixtures/adobeweb/fakestate.mjs";
import { serveFakeAdobe } from "./fixtures/adobeweb/fakehttp";

const LONG = Array.from({ length: 50 }, (_, i) => `title${i}`).join(" ");
const profile = mkdtempSync(path.join(tmpdir(), "adobe-e2e-"));
const site: FakeState = createFakeState([]);
let web: Server;
let helper: ChildProcess;
let base = "";
let origin = "";

const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
const post = async (what: string, body: unknown) => {
  const res = await fetch(`${base}/adobe-web/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() as Record<string, any> };
};
const look = async (runId: string): Promise<AdobeRunView> => (await (await fetch(`${base}/adobe-web/progress?runId=${runId}`)).json()).run;

async function runToEnd(want: Record<string, unknown>): Promise<{ view: AdobeRunView }> {
  const { body } = await post("start", { category: "10432", ai: "yes", ...want });
  for (let i = 0; i < 1200; i += 1) {
    const view = await look(body.runId);
    if (view.state === "ended") return { view };
    await pause(25);
  }
  throw new Error(`the run did not end: ${JSON.stringify(await look(body.runId))}`);
}

function reset(files: FakeState["files"], flags: FakeState["flags"] = {}): void {
  site.files = files;
  site.submits.length = 0;
  for (const key of Object.keys(site.flags)) delete (site.flags as Record<string, unknown>)[key];
  Object.assign(site.flags, flags);
}

async function startHelper(origin: string): Promise<string> {
  helper = spawn(process.execPath, [path.resolve("tools/bridge/server.mjs"), "--port", "0", "--no-update-watch"], {
    env: { ...process.env, INKSCAPE_PATH: "/nonexistent", ADOBE_WEB_ORIGIN: origin, ADOBE_WEB_PROFILE: profile, ADOBE_WEB_HEADLESS: "1", ADOBE_WEB_POLL_MS: "25" },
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

describe.skipIf(!findBrowser(process.env, ADOBE_NAMING).found)("the Adobe run in a real browser", () => {
  beforeAll(async () => {
    const served = await serveFakeAdobe(site);
    web = served.server;
    origin = served.origin;
    base = await startHelper(served.origin);
  }, 30_000);
  afterAll(async () => {
    await post("close", {}).catch(() => null);
    await pause(1500); // the hidden Chrome leaves and lets go of its profile
    helper?.kill();
    web?.close();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ }
  });

  it("does everything but the last Submit, then sends for real in two rounds", async () => {
    reset(fakeFiles(130, (n) => (n === 7 ? { title: LONG } : n === 9 ? { keywords: 1 } : {})), { autoCategoryMs: 60 });
    const trial = await runToEnd({ stopBeforeSubmit: true });
    expect(trial.view.result).toMatchObject({ ok: true, trial: true, submitted: 0, tried: 99, shortened: 1, inNew: 130 });
    expect(trial.view.result!.steps).toEqual(["signed-in", "opened", "answers", "titles", "saved", "submit", "terms", "chosen", "last-ready"]);
    expect(site.submits).toEqual([]);

    const { view } = await runToEnd({});
    expect(view.result).toMatchObject({ ok: true, trial: false, submitted: 129, submits: 2, unsure: 0, inNew: 1 });
    expect(view.result!.stuck).toEqual([{ id: "7000000009", name: "0009-icon_01_v1.eps", reason: expect.stringMatching(/1 keyword —/) }]);
    expect(site.submits.map((s) => s.length)).toEqual([99, 30]);
    const sent = site.submits.flat();
    expect(sent.every((f) => f.category === "10432" && f.releases === "no" && f.ai && f.title.length <= 200)).toBe(true);
  }, 60_000);

  it("reads in tab Not accepted why each of the newest files was turned back, over two pages", async () => {
    reset([]);
    site.notAccepted = fakeDeclinedFiles(110, (n) => (n === 2 ? { cause: 9, label: "Qualitätsprobleme" } : n === 3 ? { noThumb: true } : {}));
    const { body } = await post("declined", { count: 104 });
    let view = await look(body.runId);
    for (let i = 0; i < 1600 && view.state !== "ended"; i += 1) { await pause(25); view = await look(body.runId); }
    expect(view).toMatchObject({ job: "declined", result: { ok: true, checked: 104, total: 110, unread: 0 } });
    const files = (view.result as unknown as { files: Array<{ name: string; cause: number }> }).files;
    expect(files.slice(0, 3).map((f) => [f.name, f.cause])).toEqual([["0001-icon_1_v1.eps", 8], ["0002-icon_2_v1.eps", 9], ["0003-icon_3_v1.eps", 8]]);
    expect(site.submits).toEqual([]);
  }, 60_000);

  it("tells how many files are in review and in New, and presses nothing", async () => {
    reset(fakeFiles(3));
    site.inReview = 212;
    const { body } = await post("counts", {});
    let view = await look(body.runId);
    for (let i = 0; i < 400 && view.state !== "ended"; i += 1) { await pause(25); view = await look(body.runId); }
    expect(view).toMatchObject({ job: "counts", result: { ok: true, inReview: 212, inNew: 3, blocked: null } });
    expect(site.submits).toEqual([]);
  }, 30_000);

  it("stops at Adobe's submission limit and counts what stayed in New", async () => {
    reset(fakeFiles(12), { limit: 5 });
    const { view } = await runToEnd({});
    expect(view.result).toMatchObject({ ok: false, code: "limit", submitted: 5, submits: 1, unsure: 0, inNew: 7 });
    expect(site.files).toHaveLength(7);
  }, 30_000);

  it("waits for the sign-in, refuses a second run meanwhile, and stops on Cancel", async () => {
    reset([fakeFile(1)], { signedOutLoads: 99 });
    const { body } = await post("start", { category: "10432", ai: "no" });
    for (let i = 0; i < 200 && (await look(body.runId)).progress?.phase !== "sign-in"; i += 1) await pause(25);
    expect((await look(body.runId)).progress?.phase).toBe("sign-in");
    expect(await post("start", { category: "10432", ai: "no" })).toMatchObject({ status: 409, body: { code: "busy", runId: body.runId } });
    expect((await post("cancel", { runId: "another" })).body.cancelled).toBe(false);
    expect((await post("cancel", { runId: body.runId })).body.cancelled).toBe(true);
    for (let i = 0; i < 100 && (await look(body.runId)).state !== "ended"; i += 1) await pause(25);
    expect((await look(body.runId)).result).toMatchObject({ ok: false, code: "cancelled", submitted: 0 });
  }, 30_000);

  it("shows one tab only, also when Chrome brings the old ones back: the person must sign in where the robot looks", async () => {
    const own = mkdtempSync(path.join(tmpdir(), "adobe-tabs-"));
    reset([fakeFile(1)], { signedOutLoads: 99 });
    const env = { ...process.env, ADOBE_WEB_PROFILE: own, ADOBE_WEB_HEADLESS: "1", ADOBE_WEB_ORIGIN: origin };
    const tabs = async () => {
      const port = readFileSync(path.join(own, "DevToolsActivePort"), "utf8").split("\n")[0];
      return (await (await fetch(`http://127.0.0.1:${port}/json`)).json() as Array<{ type: string; url: string }>).filter((t) => t.type === "page").map((t) => t.url);
    };
    for (const page of [1, 2, 3]) {
      const browser = await openAdobeBrowser(env);
      if (!browser.ok) throw new Error(browser.reason);
      await browser.page.open(page);
      await pause(2600);
      expect(await tabs()).toEqual([expect.stringMatching(page === 1 ? /\/uploads$/ : new RegExp(`page=${page}$`))]);
      browser.close();
      await pause(2000);
    }
    try { rmSync(own, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ }
  }, 60_000);

  it("goes on in its own tab when the window stayed open, as after a restart of the helper", async () => {
    const own = mkdtempSync(path.join(tmpdir(), "adobe-again-"));
    reset([fakeFile(1)], { signedOutLoads: 99 });
    const env = { ...process.env, ADOBE_WEB_PROFILE: own, ADOBE_WEB_HEADLESS: "1", ADOBE_WEB_ORIGIN: origin };
    const first = await openAdobeBrowser(env);
    if (!first.ok) throw new Error(first.reason);
    await first.page.open(1);
    const port = readFileSync(path.join(own, "DevToolsActivePort"), "utf8").split("\n")[0];
    await pause(1800); // the clean-up after a start is over
    await fetch(`http://127.0.0.1:${port}/json/new?${origin}/fakeclient.mjs?mine`, { method: "PUT" }); // a tab the user opened there
    const again = await openAdobeBrowser(env); // nobody closed the first one: the old helper just went away
    if (!again.ok) throw new Error(again.reason);
    await again.page.open(2);
    await pause(300);
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json() as Array<{ type: string; url: string }>;
    expect(list.filter((t) => t.type === "page").map((t) => t.url.replace(origin, "")).sort()).toEqual(["/fakeclient.mjs?mine", "/uk/uploads?limit=100&page=2"]);
    first.close();
    await pause(1500);
    try { rmSync(own, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ }
  }, 30_000);

  it("leaves a tab alone that another run drives in the same browser", async () => {
    const own = mkdtempSync(path.join(tmpdir(), "adobe-shared-"));
    reset([fakeFile(1)], { signedOutLoads: 99 });
    const env = { ...process.env, ADOBE_WEB_PROFILE: own, ADOBE_WEB_HEADLESS: "1", ADOBE_WEB_ORIGIN: origin };
    const adobe = await openAdobeBrowser(env);
    if (!adobe.ok) throw new Error(adobe.reason);
    const [port, address] = readFileSync(path.join(own, "DevToolsActivePort"), "utf8").trim().split("\n");
    const getty = openCdp(`ws://127.0.0.1:${port}${address.trim()}`);
    await getty.ready;
    const { targetId } = await openPage(getty); // still about:blank, as in the first moment of a Getty upload
    await adobe.page.open(1);
    await pause(2200);
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json() as Array<{ id: string }>;
    expect(list.map((t) => t.id)).toContain(targetId);
    getty.close();
    adobe.close();
    await pause(1500);
    try { rmSync(own, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ }
  }, 30_000);

  it("needs no second sign-in after the browser was really closed", async () => {
    reset(fakeFiles(2), { cookieSignIn: true });
    await post("close", {});
    await pause(2000);
    expect((await runToEnd({})).view.result).toMatchObject({ ok: true, submitted: 2 });
    expect(site.flags.signIns).toBe(1);
    await post("close", {}); // a hidden browser ends here, as when the user closes the window
    await pause(2500);
    site.files = fakeFiles(3);
    expect((await runToEnd({})).view.result).toMatchObject({ ok: true, submitted: 3 });
    expect(site.flags.signIns).toBe(1);
  }, 60_000);

  it("answers “Leave site?” when Adobe could not save a file, and goes on", async () => {
    reset([fakeFile(1, { failSave: true }), fakeFile(2)]);
    const { view } = await runToEnd({});
    expect(view.result).toMatchObject({ ok: true, submitted: 1 });
    expect(view.result!.stuck).toEqual([{ id: "7000000001", name: "0001-icon_01_v1.eps", reason: expect.stringMatching(/could not save/) }]);
  }, 30_000);

  it("starts again cleanly after a Cancel in the middle", async () => {
    reset(fakeFiles(3), {});
    const { body } = await post("start", { category: "10432", ai: "yes" });
    for (let i = 0; i < 400 && (await look(body.runId)).progress?.phase !== "answers"; i += 1) await pause(5);
    await post("cancel", { runId: body.runId }); // the answers may be on the page, unsaved
    for (let i = 0; i < 100 && (await look(body.runId)).state !== "ended"; i += 1) await pause(25);
    expect((await runToEnd({})).view.result).toMatchObject({ ok: true, submitted: 3 });
  }, 30_000);
});
