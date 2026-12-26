// folder.mjs — from 123RF's FTP folder to tab Draft: "Upload content" → Vectors → Commercial →
// Proceed → "Upload via FTP", the check whether all files are in 123RF's list, its Proceed,
// and the wait until they are in Draft (user, 2026-12-26: without it "it not show up in drafts").

import { checkCancel, sleep, StopRun } from "../webdriver/waits.mjs";
import { look, lookCalm, openDraft } from "./look.mjs";

const TRIES = 2;
const NOT_LISTED = "not in 123RF’s list of files taken in from FTP: look there, or upload it again";
const REFUSED = "123RF did not take it in from FTP";

/** A name as both sides know it: 123RF shows it without the ending, a Random batch puts a number in front. */
const stem = (name) => name.replace(/^\d{4}-/, "").replace(/\.(eps|jpe?g|svg|png|zip)$/i, "").toLowerCase();

/**
 * The files the app sent that are not in 123RF's list. The history does not say what was taken in
 * before, so it counts from the oldest upload that has a file in the list; without one nobody can tell.
 */
export function missingOf(sent, listed) {
  const here = new Set(listed.map(stem));
  const first = Math.min(...sent.filter((f) => here.has(stem(f.name))).map((f) => f.at));
  const names = new Map();
  for (const file of sent) {
    const key = stem(file.name);
    if (file.at >= first && !here.has(key) && !names.has(key)) names.set(key, file.name);
  }
  return [...names.values()];
}

/** Presses until the page `to` is there. A press on another page than its own does nothing, so a second one is safe. */
async function go(page, press, to, what, o) {
  for (let i = 0; i < TRIES; i += 1) {
    checkCancel(o);
    await press();
    const there = await look(page, (r) => r.screen === to, o.stepMs, o);
    if (there !== null) return there;
  }
  throw new StopRun("page", `123RF did not go on after “${what}”`);
}

async function toUpload(page, o) {
  o.phase("ftp");
  await go(page, page.uploadContent, "choose", "Upload content", o);
  const license = await go(page, page.vectors, "license", "Vectors", o);
  if (!license.commercial) {
    await page.commercial();
    if (await look(page, (r) => r.commercial, o.fieldMs, o) === null) throw new StopRun("page", "123RF did not let the licence “Commercial” be chosen");
  }
  await go(page, page.license, "upload", "Commercial · Proceed", o);
  o.tally.done("vectors");
}

const listOf = (r) => r.queue?.names ?? [];

/** Waits while the list grows. Its last reading; one without files when 123RF has nothing to take in. */
async function readList(page, o) {
  let last = "", since = Date.now(), still = false;
  const seen = await lookCalm(page, (r) => {
    const now = JSON.stringify([r.screen, r.queue]);
    if (now !== last) { last = now; since = Date.now(); }
    still = Date.now() - since >= (listOf(r).length > 0 ? o.queueMs : o.idleMs);
    o.tally.set({ taken: listOf(r).length });
    return still || (r.queue !== null && r.queue.done && listOf(r).length > 0);
  }, 24 * 3_600_000, o);
  if (listOf(seen).length > 0 && !seen.queue.done) throw new StopRun("page", `123RF’s upload queue did not finish: it still says “${seen.queue.status}”`);
  return seen;
}

/** The list, looked at again with "Refresh FTP" while files of the app are missing in it. */
async function fullList(page, sent, o) {
  for (let i = 0; ; i += 1) {
    const seen = await readList(page, o), names = listOf(seen), refused = seen.queue?.refused ?? [];
    const missing = missingOf(sent, [...names, ...refused]);
    const enough = names.length === 0 ? i >= 1 : missing.length === 0 || i >= o.refreshes;
    if (enough || seen.screen !== "queue") return { names, refused, missing };
    checkCancel(o);
    await page.refresh();
    await sleep(o.refreshMs, o.signal);
  }
}

/** Takes the files in from the FTP folder; answers how many. 0 = the folder was empty, and nothing was agreed to. */
export async function takeIn(page, sent, o) {
  await toUpload(page, o);
  checkCancel(o);
  o.phase("queue");
  await page.viaFtp();
  if (await look(page, (r) => r.screen === "queue", o.idleMs, o) === null) await page.viaFtp();
  const { names, refused, missing } = await fullList(page, sent, o);
  o.tally.done("via-ftp");
  if (names.length + refused.length > 0) o.tally.done("queue");
  const left = [...refused.map((name) => [name, REFUSED]), ...missing.map((name) => [name, NOT_LISTED])];
  for (const [name, reason] of left) o.tally.stuck({ id: `ftp:${name}`, name, reason, away: true });
  if (names.length === 0) return 0;
  await go(page, page.proceed, "manage", "Proceed", o);
  o.tally.done("proceed");
  o.phase("arriving");
  await sleep(o.proceedMs, o.signal);
  checkCancel(o);
  return names.length;
}

/** Loads Draft again until it holds `goal` files, or until no more have come for a while. */
export async function waitForDraft(page, goal, taken, o) {
  let most = -1, since = Date.now();
  for (;;) {
    const shown = await openDraft(page, 1, o, "arriving"), now = shown.counts.draft;
    if (now > goal - taken) o.tally.done("arrived");
    if (now > most) { most = now; since = Date.now(); }
    if (now >= goal || Date.now() - since >= o.draftMs) return shown;
    o.tally.now(`${Math.max(0, now - goal + taken)} of ${taken}`);
    await sleep(o.reloadMs, o.signal);
    checkCancel(o);
  }
}
