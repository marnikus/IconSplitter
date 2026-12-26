// folder.mjs — from 123RF's FTP folder to tab Draft: "Upload content" → Vectors → Commercial →
// Proceed → "Upload via FTP", the check whether all files are in 123RF's list, its Proceed,
// and the wait until they are in Draft (user, 2026-12-26: without it "it not show up in drafts").

import { checkCancel, sleep, StopRun } from "../webdriver/waits.mjs";
import { loadDraft, look, lookCalm } from "./look.mjs";

const TRIES = 2;
const NOT_LISTED = "not in 123RF’s list of files taken in from FTP: look there, or upload it again";
const EMPTY = "nothing there so far, looking a little longer";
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

/** 123RF says so; or it says a word the robot does not know, and all files it counts have stood in the list for a while. */
function through(queue, quiet, o) {
  if (queue === null || queue.names.length === 0) return false;
  return queue.done || (!queue.working && quiet >= o.settleMs && queue.names.length + queue.refused.length >= queue.total);
}

/**
 * Waits while the list grows: `{ screen, names, refused }`, without names when 123RF has nothing to take in. When the person
 * pressed Proceed in the window themselves, Manage Content is there and the names are those last seen.
 */
async function readList(page, o) {
  let last = "", since = Date.now(), list = null, ended = false;
  const seen = await lookCalm(page, (r) => {
    const now = JSON.stringify([r.screen, r.queue]);
    if (now !== last) { last = now; since = Date.now(); }
    if (listOf(r).length > 0) { list = r.queue; o.tally.set({ taken: list.names.length, name: "" }); }
    else if (list === null) o.tally.set({ name: EMPTY });
    const quiet = Date.now() - since;
    ended = through(r.queue, quiet, o);
    return ended || quiet >= (listOf(r).length > 0 ? o.queueMs : o.idleMs);
  }, 24 * 3_600_000, o);
  if (listOf(seen).length > 0 && !ended) throw new StopRun("page", `123RF’s upload queue did not finish: it still says “${seen.queue.status}”`);
  const shown = seen.screen === "manage" ? list : seen.queue;
  return { screen: seen.screen, names: shown?.names ?? [], refused: shown?.refused ?? [] };
}

/**
 * The list, looked at again with "Refresh FTP" while files of the app are missing in it. `rest` = how many should be in it
 * (null = not known): files that 123RF brought to Draft by itself are not missing, and Draft shows no names.
 */
async function fullList(page, sent, rest, o) {
  for (let i = 0; ; i += 1) {
    const { screen, names, refused } = await readList(page, o);
    const missing = missingOf(sent, [...names, ...refused]), short = rest === null ? missing.length : rest - names.length - refused.length;
    const enough = names.length === 0 ? i >= 1 : missing.length === 0 || short <= 0 || i >= o.refreshes;
    if (enough || screen !== "queue") return { screen, names, refused, missing: missing.length <= short ? missing : [] };
    checkCancel(o);
    await page.refresh();
    await sleep(o.refreshMs, o.signal);
  }
}

/** Takes the files in from the FTP folder; answers how many. 0 = the folder was empty, and nothing was agreed to. */
export async function takeIn(page, sent, rest, o) {
  await toUpload(page, o);
  checkCancel(o);
  o.phase("queue");
  await page.viaFtp();
  if (await look(page, (r) => r.screen === "queue", o.idleMs, o) === null) await page.viaFtp();
  const { screen, names, refused, missing } = await fullList(page, sent, rest, o);
  o.tally.done("via-ftp");
  if (names.length + refused.length > 0) o.tally.done("queue");
  const left = [...refused.map((name) => [name, REFUSED]), ...missing.map((name) => [name, NOT_LISTED])];
  for (const [name, reason] of left) o.tally.stuck({ id: `ftp:${name}`, name, reason, away: true });
  if (names.length === 0) return 0;
  if (screen !== "manage") await go(page, page.proceed, "manage", "Proceed", o);
  o.tally.done("proceed");
  o.phase("arriving");
  await sleep(o.proceedMs, o.signal);
  checkCancel(o);
  return names.length;
}

/**
 * Loads Draft again until it holds `goal` files, `coming` of them new, or until no more have come for `ms`. While 123RF works on the
 * files the tab may not get ready at all: that is no end, only "not yet" (user, 2026-12-26: "it wait not enough").
 */
export async function waitForDraft(page, { goal, coming, ms }, o) {
  let most = -1, since = Date.now();
  for (;;) {
    const { shown, why } = await loadDraft(page, o, "arriving"), now = shown?.counts.draft ?? -1;
    if (now > goal - coming) o.tally.done("arrived");
    if (now > most) { most = now; since = Date.now(); }
    const over = Date.now() - since >= ms;
    if (shown !== null && (over || now >= goal)) return shown;
    if (over) throw new StopRun("page", why);
    o.tally.now(`${Math.max(0, most - goal + coming)} of ${coming}`);
    await sleep(o.reloadMs, o.signal);
    checkCancel(o);
  }
}
