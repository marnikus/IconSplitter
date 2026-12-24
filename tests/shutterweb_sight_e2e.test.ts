// @vitest-environment node
// Vision submission as a whole: the real robot → a real (hidden) Chrome → Windows' own text
// recognition → a page on this machine that only LOOKS like Shutterstock's
// (fixtures/shutterweb/lookalike.mjs). Skipped where there is no Windows or no Chrome.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openShutterBrowser, SHUTTER_NAMING } from "../tools/bridge/shutterweb/browser.mjs";
import type { ShutterWant } from "../tools/bridge/shutterweb/flow.mjs";
import { createShutterRuns } from "../tools/bridge/shutterweb/run.mjs";
import { findBrowser } from "../tools/bridge/webdriver/browser.mjs";
import { canRead } from "../tools/bridge/webdriver/ocr.mjs";
import { createShutterState, fakeUploads, textsFor, type ShutterState } from "./fixtures/shutterweb/fakestate.mjs";
import { serveFakeShutter } from "./fixtures/shutterweb/fakehttp";

const ready = canRead() && findBrowser(process.env, SHUTTER_NAMING).found;

/** One run on the page that only looks like Shutterstock's; the folder of its own Chrome goes away with it. */
async function lookAndClick(site: ShutterState, want: Partial<ShutterWant>, count = false) {
  const { origin, server } = await serveFakeShutter(site, true);
  const profile = mkdtempSync(path.join(tmpdir(), "shutter-sight-"));
  const env = { ...process.env, SHUTTER_WEB_ORIGIN: origin, SHUTTER_WEB_PROFILE: profile, SHUTTER_WEB_HEADLESS: "1" };
  const runs = createShutterRuns({ open: () => openShutterBrowser(env), timing: { emptyMs: 500, lagMs: 200, pollMs: 100, savedMs: 4000 } });
  try {
    const run = runs.start({ category: "Signs/Symbols", files: [], vision: true, ...want });
    if (!run.ok) throw new Error(run.reason);
    const done = await run.finished;
    if (!count) return done;
    const look = runs.start({ job: "shutter-counts", vision: true }); // as Auto upload does an hour later
    if (!look.ok) throw new Error(look.reason);
    return { ...done, counts: await look.finished };
  } finally {
    runs.close();
    server.close();
    await new Promise((resolve) => { setTimeout(resolve, 1500); }); // the hidden Chrome lets go of its profile
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ }
  }
}

describe.skipIf(!ready)("submitting by looking and clicking alone", () => {
  it("selects all, sets the category once, submits, and lets the person answer; no folder is open", async () => {
    const keywords = ["icon", "vector", "line", "web", "sign", "symbol", "design"];
    const site = createShutterState(fakeUploads(6, (n) => ({ description: `Five words of file number ${n}`, keywords })), { ask: "Do you own these files?", personMs: 9000, pending: 58, pictureMs: 900 });
    expect(await lookAndClick(site, {}, true)).toMatchObject({
      counts: { ok: true, inReview: 64, inNew: 0 }, ok: true, submitted: 6, filled: 6, submits: 1, inNew: 0, stuck: [], asked: [{ text: expect.stringMatching(/Do you own these files/) }] });
    expect(site.submits.map((sent) => sent.map((f) => f.category))).toEqual([Array(6).fill("Signs/Symbols")]);
    expect(site.saves).toBe(6);
    expect(site.notes).toEqual(["Select page", "Select page"]); // for the category, and before Submit; never “Delete”
  }, 110_000);

  it("goes past a page of strangers, and gives a file its missing texts after a click for its full name", async () => {
    const names = ["Somebody_elses_file_of_another_day.eps", "0001-Minimal_people_with_a_boat_scene_teamwork.eps"];
    const site = createShutterState(fakeUploads(2, (n) => ({ name: names[n - 1] })), { pageSize: 1 });
    const files = textsFor(site.files).slice(1).map((f) => ({ ...f, description: "Two people sail with a small boat" }));
    expect(await lookAndClick(site, { files })).toMatchObject({
      ok: true, submitted: 1, filled: 1, submits: 1, inNew: 1, stuck: [{ name: names[0], reason: expect.stringMatching(/title or keywords are missing/) }],
    });
    expect(site.submits).toMatchObject([[{ name: names[1], description: "Two people sail with a small boat", keywords: files[0].keywords, category: "Signs/Symbols" }]]);
  }, 110_000);
});
