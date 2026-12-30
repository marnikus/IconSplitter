// @vitest-environment node
// The whole chain as the app uses it: the real helper → a real (hidden) Chrome → the
// stand-in 123RF on this machine. Skipped only where no Chrome/Edge exists.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RF123_NAMING } from "../tools/bridge/rf123web/browser.mjs";
import type { Rf123RunView } from "../tools/bridge/rf123web/run.mjs";
import { findBrowser } from "../tools/bridge/webdriver/browser.mjs";
import { serveFakeRf123 } from "./fixtures/rf123web/fakehttp";
import { createRf123State, fakeFiles, sentFor, type FakeFile, type Rf123Flags } from "./fixtures/rf123web/fakestate.mjs";

const profile = mkdtempSync(path.join(tmpdir(), "rf123-e2e-"));
const site = createRf123State();
let web: Server;
let helper: ChildProcess;
let base = "";

const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
const post = async (what: string, body: unknown) => {
  const res = await fetch(`${base}/rf123-web/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() as Record<string, any> };
};
const look = async (runId: string): Promise<Rf123RunView> => (await (await fetch(`${base}/rf123-web/progress?runId=${runId}`)).json()).run;

async function until(runId: string, test: (view: Rf123RunView) => boolean): Promise<Rf123RunView> {
  for (let i = 0; i < 1200; i += 1) {
    const view = await look(runId);
    if (test(view)) return view;
    await pause(25);
  }
  throw new Error(`the run did not get there: ${JSON.stringify(await look(runId))}`);
}

async function runToEnd(sent: FakeFile[], patch: Record<string, unknown> = {}): Promise<Rf123RunView> {
  const { body } = await post("start", { sent: sentFor(sent), ...patch });
  return until(body.runId, (view) => view.state === "ended");
}

function reset(files: { ftp?: FakeFile[]; draft?: FakeFile[] }, flags: Rf123Flags = {}): void {
  Object.assign(site, { ftp: files.ftp ?? [], draft: files.draft ?? [], listed: [], refused: [], working: [], pending: 0, loads: 0, submits: [], notes: [], terms: 0, slowed: 0 });
  for (const key of Object.keys(site.flags)) delete (site.flags as Record<string, unknown>)[key];
  Object.assign(site.flags, flags);
}

async function startHelper(origin: string): Promise<string> {
  helper = spawn(process.execPath, [path.resolve("tools/bridge/server.mjs"), "--port", "0", "--no-update-watch"], {
    env: { ...process.env, INKSCAPE_PATH: "/nonexistent", RF123_WEB_ORIGIN: origin, RF123_WEB_PROFILE: profile, RF123_WEB_HEADLESS: "1", RF123_WEB_POLL_MS: "20" },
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

describe.skipIf(!findBrowser(process.env, RF123_NAMING).found)("the 123RF run in a real browser", () => {
  beforeAll(async () => {
    const served = await serveFakeRf123(site);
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

  it("does everything but Submit in a test run, then sends for real, over two pages of Draft", async () => {
    const ftp = fakeFiles(5);
    reset({ ftp, draft: fakeFiles(1, 90) }, { pageSize: 4, takeAtOnce: 2, arriveLoads: 2 });
    expect((await runToEnd(ftp, { stopBeforeSubmit: true })).result).toMatchObject({ ok: true, trial: true, taken: 5, tried: 4, submitted: 0, inNew: 6, stuck: [] });
    expect([site.submits, site.terms]).toEqual([[], 1]);
    expect((await runToEnd(ftp)).result).toMatchObject({ ok: true, taken: 0, submitted: 6, submits: 2, unsure: 0, inNew: 0, stuck: [] });
    expect([site.submits.map((s) => s.length), site.terms, site.notes.filter((n) => n !== "Refresh FTP")]).toEqual([[4, 2], 1, []]);
  }, 60_000);

  it("goes the whole way in Czech, also when Draft is slow after Proceed and 123RF's tutorial lies over it", async () => {
    const ftp = fakeFiles(3);
    reset({ ftp }, { slowLoads: 1, slowShows: "number", tour: true });
    Object.assign(site.words, { completed: "Dokončeno", total: "Celkem: # souborů", submit: "Odeslat (#) fotografií" });
    expect((await runToEnd(ftp)).result).toMatchObject({ ok: true, taken: 3, submitted: 3, stuck: [], inNew: 0, asked: [] });
    expect(new Set(site.notes)).toEqual(new Set(["tutorial: skip"]));
  }, 60_000);

  it("sends what is ready, and the vectors 123RF works on for long when they come (2026-12-30)", async () => {
    const ftp = fakeFiles(4);
    reset({ ftp }, { inWork: { names: [ftp[1].name], looks: 1, then: "draft" } });
    expect((await runToEnd(ftp, { due: 4 })).result).toMatchObject({ ok: true, taken: 4, submitted: 4, stuck: [], inNew: 0, settled: { left: 0, maybe: 0 } });
    expect([site.submits.map((s) => s.length), site.terms]).toEqual([[3, 1], 1]);
  }, 60_000);

  it("leaves the FTP folder out when all uploaded files are in Draft already, and comes back from an empty one", async () => {
    const files = fakeFiles(4);
    reset({ draft: files });
    expect((await runToEnd(files, { due: 4 })).result).toMatchObject({ ok: true, taken: 0, submitted: 4, stuck: [], inNew: 0, due: 4, settled: { at: 1000, left: 0, maybe: 0 } });
    expect([site.notes, site.terms]).toEqual([[], 0]);
    reset({ draft: files.slice(0, 1) });
    const { result } = await runToEnd(files.slice(0, 2), { due: 2 });
    expect(result).toMatchObject({ ok: true, taken: 0, submitted: 1, inNew: 0, settled: { left: 0, maybe: 1 }, stuck: [{ away: true }] });
    expect(site.notes).toEqual(["Refresh FTP"]);
  }, 60_000);

  it("only counts for Auto upload: files in review and files in Draft, nothing pressed", async () => {
    reset({ draft: fakeFiles(2), ftp: fakeFiles(3, 20) });
    site.pending = 212;
    const { body } = await post("counts", {});
    expect(await until(body.runId, (view) => view.state === "ended")).toMatchObject({ job: "rf123-counts", result: { ok: true, inReview: 212, inNew: 2, blocked: null } });
    expect([site.submits, site.terms, site.notes, site.ftp.length]).toEqual([[], 0, [], 3]);
  }, 40_000);

  it("turns the page of Draft when 123RF does not take the files of the first one", async () => {
    const draft = fakeFiles(5);
    reset({ draft }, { pageSize: 3, refuse: draft.slice(0, 3).map((f) => f.id) });
    expect((await runToEnd([])).result).toMatchObject({ ok: true, submitted: 2, inNew: 3, submits: 2 });
  }, 60_000);

  it("waits for the person at an unknown pop-up and goes on after the answer", async () => {
    reset({ draft: fakeFiles(1) }, { ask: "Do you own these files?" });
    expect((await runToEnd([])).result).toMatchObject({ ok: true, submitted: 1, asked: [{ text: "Do you own these files?" }] });
  }, 40_000);

  it("waits for the sign-in, refuses a second run meanwhile, and stops on Cancel", async () => {
    reset({ draft: fakeFiles(1) }, { signedOutLoads: 99 });
    const { body } = await post("start", { sent: [] });
    await until(body.runId, (view) => view.progress?.phase === "sign-in");
    expect(await post("start", { sent: [] })).toMatchObject({ status: 409, body: { code: "busy", runId: body.runId } });
    expect((await post("cancel", { runId: body.runId })).body.cancelled).toBe(true);
    expect((await until(body.runId, (view) => view.state === "ended")).result).toMatchObject({ ok: false, code: "cancelled", submitted: 0 });
  }, 40_000);

  it("is named in the helper's health, and refuses an empty request", async () => {
    expect((await (await fetch(`${base}/health`)).json()).rf123Web).toMatchObject({ ready: true, browser: "found" });
    expect(await post("start", {})).toMatchObject({ status: 400, body: { code: "bad-request" } });
  });
});
