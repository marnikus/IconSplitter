// @vitest-environment node
// The whole chain as the app uses it: the real helper → a real (hidden) Chrome → the
// stand-in Shutterstock on this machine. Skipped only where no Chrome/Edge exists.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SHUTTER_NAMING } from "../tools/bridge/shutterweb/browser.mjs";
import type { ShutterRunView } from "../tools/bridge/shutterweb/run.mjs";
import { findBrowser } from "../tools/bridge/webdriver/browser.mjs";
import { createShutterState, fakeUploads, textsFor, type ShutterState } from "./fixtures/shutterweb/fakestate.mjs";
import { serveFakeShutter } from "./fixtures/shutterweb/fakehttp";

const profile = mkdtempSync(path.join(tmpdir(), "shutter-e2e-"));
const site: ShutterState = createShutterState([]);
let web: Server;
let helper: ChildProcess;
let base = "";

const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
const post = async (what: string, body: unknown) => {
  const res = await fetch(`${base}/shutter-web/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() as Record<string, any> };
};
const look = async (runId: string): Promise<ShutterRunView> => (await (await fetch(`${base}/shutter-web/progress?runId=${runId}`)).json()).run;

async function until(runId: string, test: (view: ShutterRunView) => boolean): Promise<ShutterRunView> {
  for (let i = 0; i < 1200; i += 1) {
    const view = await look(runId);
    if (test(view)) return view;
    await pause(25);
  }
  throw new Error(`the run did not get there: ${JSON.stringify(await look(runId))}`);
}

async function runToEnd(patch: Record<string, unknown> = {}): Promise<ShutterRunView> {
  const { body } = await post("start", { category: "Objects", files: textsFor(site.files), ...patch });
  return until(body.runId, (view) => view.state === "ended");
}

function reset(files: ShutterState["files"], flags: ShutterState["flags"] = {}): void {
  site.files = files;
  site.submits.length = 0;
  site.loads = 0;
  for (const key of Object.keys(site.flags)) delete (site.flags as Record<string, unknown>)[key];
  Object.assign(site.flags, flags);
}

async function startHelper(origin: string): Promise<string> {
  helper = spawn(process.execPath, [path.resolve("tools/bridge/server.mjs"), "--port", "0", "--no-update-watch"], {
    env: { ...process.env, INKSCAPE_PATH: "/nonexistent", SHUTTER_WEB_ORIGIN: origin, SHUTTER_WEB_PROFILE: profile, SHUTTER_WEB_HEADLESS: "1", SHUTTER_WEB_POLL_MS: "25" },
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

describe.skipIf(!findBrowser(process.env, SHUTTER_NAMING).found)("the Shutterstock run in a real browser", () => {
  beforeAll(async () => {
    const served = await serveFakeShutter(site);
    web = served.server;
    base = await startHelper(served.origin);
  }, 30_000);
  afterAll(async () => {
    await post("close", {}).catch(() => null);
    await pause(1500); // the hidden Chrome leaves and lets go of its profile
    helper?.kill();
    web?.close();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ }
  });

  it("does everything but Submit, then sends for real over two pages", async () => {
    reset(fakeUploads(5), { pageSize: 3 });
    const files = textsFor(site.files);
    expect((await runToEnd({ stopBeforeSubmit: true })).result).toMatchObject({ ok: true, trial: true, tried: 3, filled: 3, submitted: 0, inNew: 5 });
    expect(site.submits).toEqual([]);

    const { result } = await runToEnd();
    expect(result).toMatchObject({ ok: true, trial: false, submitted: 5, filled: 2, submits: 2, unsure: 0, inNew: 0, stuck: [] });
    expect(site.submits.map((s) => s.length)).toEqual([3, 2]);
    expect(site.submits.flat().map((f) => [f.description, f.keywords, f.category])).toEqual(files.map((f) => [f.description, f.keywords, "Objects"]));
  }, 60_000);

  it("waits for the person at an unknown pop-up and goes on after the answer", async () => {
    reset(fakeUploads(1), { ask: "Do you own these files?" });
    const { result } = await runToEnd();
    expect(result).toMatchObject({ ok: true, submitted: 1, asked: [{ text: "Do you own these files?" }] });
  }, 30_000);

  it("only counts for Auto upload: files in review and files waiting, nothing pressed", async () => {
    reset(fakeUploads(3), { pending: 212 });
    const { body } = await post("counts", { vision: false });
    expect(await until(body.runId, (view) => view.state === "ended")).toMatchObject({ job: "shutter-counts", result: { ok: true, inReview: 212, inNew: 3, blocked: null } });
    expect(site.submits).toEqual([]);
  }, 30_000);

  it("waits for the sign-in, refuses a second run meanwhile, and stops on Cancel", async () => {
    reset(fakeUploads(1), { signedOutLoads: 99 });
    const want = { category: "Objects", files: textsFor(site.files) };
    const { body } = await post("start", want);
    await until(body.runId, (view) => view.progress?.phase === "sign-in");
    expect(await post("start", want)).toMatchObject({ status: 409, body: { code: "busy", runId: body.runId } });
    expect((await post("cancel", { runId: body.runId })).body.cancelled).toBe(true);
    expect((await until(body.runId, (view) => view.state === "ended")).result).toMatchObject({ ok: false, code: "cancelled", submitted: 0 });
  }, 40_000);

  it("is named in the helper's health, and refuses an empty request", async () => {
    expect((await (await fetch(`${base}/health`)).json()).shutterWeb).toMatchObject({ ready: true, browser: "found" });
    expect(await post("start", { category: "Objects" })).toMatchObject({ status: 400, body: { code: "bad-request" } });
  });
});
