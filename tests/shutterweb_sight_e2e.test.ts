// @vitest-environment node
// Vision submission as a whole: the real robot → a real (hidden) Chrome → Windows' own text
// recognition → a page on this machine that only LOOKS like Shutterstock's
// (fixtures/shutterweb/lookalike.mjs). Skipped where there is no Windows or no Chrome.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { openShutterBrowser, SHUTTER_NAMING } from "../tools/bridge/shutterweb/browser.mjs";
import { createShutterRuns } from "../tools/bridge/shutterweb/run.mjs";
import { findBrowser } from "../tools/bridge/webdriver/browser.mjs";
import { canRead } from "../tools/bridge/webdriver/ocr.mjs";
import { createShutterState, fakeUploads, textsFor } from "./fixtures/shutterweb/fakestate.mjs";
import { serveFakeShutter } from "./fixtures/shutterweb/fakehttp";

const NAMES = ["Somebody_elses_file_of_another_day.eps", "0001-Minimal_people_with_a_boat_scene_teamwork.eps"];

it.skipIf(!canRead() || !findBrowser(process.env, SHUTTER_NAMING).found)("fills in, submits and counts by looking and clicking alone", async () => {
  const site = createShutterState(fakeUploads(2, (n) => ({ name: NAMES[n - 1] })), { pageSize: 1, ask: "Do you own these files?", personMs: 4000 });
  const { origin, server } = await serveFakeShutter(site, true);
  const profile = mkdtempSync(path.join(tmpdir(), "shutter-sight-"));
  const runs = createShutterRuns({ open: () => openShutterBrowser({ ...process.env, SHUTTER_WEB_ORIGIN: origin, SHUTTER_WEB_PROFILE: profile, SHUTTER_WEB_HEADLESS: "1" }), timing: { emptyMs: 500, lagMs: 200, pollMs: 100 } });
  try {
    const files = textsFor(site.files).slice(1).map((f) => ({ ...f, description: "Two people sail with a small boat" }));
    const run = runs.start({ category: "Signs/Symbols", files, vision: true });
    if (!run.ok) throw new Error(run.reason);
    // Page 1 holds a stranger only; page 2 the app's own file, whose card shows a cut name.
    expect(await run.finished).toMatchObject({
      ok: true, submitted: 1, filled: 1, submits: 1, inNew: 1, asked: [{ text: expect.stringMatching(/Do you own these files/) }],
      stuck: [{ name: NAMES[0], reason: expect.stringMatching(/no icon with this file name/) }],
    });
    expect(site.submits).toMatchObject([[{ name: NAMES[1], description: "Two people sail with a small boat", keywords: files[0].keywords, category: "Signs/Symbols" }]]);
    expect(site.saves).toBe(1); // “Delete” would have been a second one
  } finally {
    runs.close();
    server.close();
    await new Promise((resolve) => { setTimeout(resolve, 1500); }); // the hidden Chrome lets go of its profile
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ }
  }
}, 110_000);
