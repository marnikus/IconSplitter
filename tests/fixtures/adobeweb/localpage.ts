// localpage.ts — the robot's page over the stand-in Adobe site, inside this
// test's own document: the REAL in-page steps, no browser.

import { pageOf, type AdobePage } from "../../../tools/bridge/adobeweb/page.mjs";
import { pageKit } from "../../../tools/bridge/adobeweb/steps.mjs";
import { fakeAdobe } from "./fakeclient.mjs";
import { fakeDeclined } from "./fakedeclined.mjs";
import { createFakeState, type FakeDeclined, type FakeFile, type FakeFlags, type FakeState } from "./fakestate.mjs";

export interface LocalSite { page: AdobePage; site: FakeState; calls: string[]; client: ReturnType<typeof fakeAdobe> }

export function localSite(files: FakeFile[], flags: FakeFlags = {}): LocalSite {
  const site = createFakeState(files, flags);
  const later = <T>(value: T) => new Promise<T>((resolve) => { setTimeout(() => resolve(value), 1); });
  const client = fakeAdobe(window, {
    flags: site.flags, load: (n) => later(site.load(n)), save: (edits) => later(site.save(edits as FakeFile[])), submit: (ids) => later(site.submit(ids)),
  });
  const calls: string[] = [];
  const page = pageOf(async (step, arg) => step(pageKit(), arg), (n) => { calls.push(`open ${n}`); return client.open(n); }, location.origin);
  return { page, site, calls, client };
}

export interface LocalDeclined { page: AdobePage["declined"]; site: FakeState; calls: string[] }

/** The robot's page over the stand-in tab "Not accepted". */
export function localDeclined(files: FakeDeclined[], flags: FakeFlags = {}): LocalDeclined {
  const site = createFakeState([], flags);
  site.notAccepted = files;
  const later = <T>(value: T) => new Promise<T>((resolve) => { setTimeout(() => resolve(value), 1); });
  const client = fakeDeclined(window, { flags: site.flags, declined: (n) => later(site.declined(n)), reason: (id) => later(site.reason(id)) });
  const calls: string[] = [];
  const page = pageOf(async (step, arg) => step(pageKit(), arg), (n, tab) => { calls.push(`${tab} ${n}`); return client.open(n); }, location.origin);
  return { page: page.declined, site, calls };
}

/** The robot's page over both stand-in tabs the auto upload looks at: "In review" and "New". */
export function localCounts(files: FakeFile[], inReview: number, flags: FakeFlags = {}): { page: AdobePage; site: FakeState; calls: string[] } {
  const site = createFakeState(files, flags);
  site.inReview = inReview;
  const later = <T>(value: T) => new Promise<T>((resolve) => { setTimeout(() => resolve(value), 1); });
  const news = fakeAdobe(window, { flags: site.flags, load: (n) => later(site.load(n)), save: () => later([]), submit: (ids) => later(site.submit(ids)) });
  const review = fakeDeclined(window, { flags: site.flags, declined: (n) => later(site.declined(n)), reason: () => later(null), review: (n) => later(site.review(n)) });
  const calls: string[] = [];
  const page = pageOf(async (step, arg) => step(pageKit(), arg), (n, tab) => {
    calls.push(`${tab} ${n}`);
    return tab === "uploads" ? news.open(n) : review.open(n, tab);
  }, location.origin);
  return { page, site, calls };
}

/** Real timing shrunk: the flow's waits, a thousand times faster. */
export const FAST = {
  pollMs: 1, calmReads: 2, loginMs: 600, humanMs: 600, loadMs: 600, busyMs: 300, fieldMs: 900, tileMs: 200, saveMs: 900, dialogMs: 900,
  againMs: 40, sendMs: 600, lagMs: 2, reopenMs: 20, reasonMs: 120, reasonPollMs: 1,
};
