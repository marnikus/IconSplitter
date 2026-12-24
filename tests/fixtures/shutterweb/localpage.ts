// localpage.ts — the robot's page over the stand-in Shutterstock, inside this test's own
// document: the REAL in-page steps, no browser.

import { pageOf, type ShutterPage } from "../../../tools/bridge/shutterweb/page.mjs";
import { pageKit } from "../../../tools/bridge/shutterweb/steps.mjs";
import { fakeShutter } from "./fakeclient.mjs";
import { createShutterState, type FakeUpload, type ShutterFlags, type ShutterState } from "./fakestate.mjs";

export interface LocalShutter { page: ShutterPage; site: ShutterState; calls: string[] }

export function localShutter(files: FakeUpload[], flags: ShutterFlags = {}): LocalShutter {
  const site = createShutterState(files, flags);
  const later = <T>(value: T) => new Promise<T>((resolve) => { setTimeout(() => resolve(value), 1); });
  const client = fakeShutter(window, { flags, load: (n) => later(site.load(n)), save: (draft) => later(site.save(draft)), submit: (ids) => later(site.submit(ids)), note: (what) => { site.notes.push(what); } });
  const calls: string[] = [];
  const page = pageOf(async (step, arg) => { if (step.name !== "readPage") calls.push(step.name); return step(pageKit(), arg); }, async () => { calls.push("open"); await client.open(); }, location.origin);
  return { page, site, calls };
}

/** Real timing shrunk. */
export const FAST = {
  pollMs: 1, tickMs: 1, calmReads: 2, loginMs: 600, humanMs: 600, loadMs: 600, emptyMs: 20, reopenMs: 20, arriveMs: 40,
  fieldMs: 600, wordMs: 40, againMs: 150, barMs: 40, savedMs: 60, sendMs: 150, lagMs: 2,
};
