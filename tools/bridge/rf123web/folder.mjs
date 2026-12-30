// folder.mjs — from 123RF's FTP folder to tab Draft: "Upload content" → Vectors → Commercial →
// Proceed → "Upload via FTP", the check whether all files are in 123RF's list, and its Proceed
// (user, 2026-12-26: without it "it not show up in drafts"). The wait in Draft: arrive.mjs.

import { checkCancel, sleep, StopRun } from "../webdriver/waits.mjs";
import { ownQueue, stem } from "./leftover.mjs";
import { look, lookCalm } from "./look.mjs";

const TRIES = 2;
const NOT_LISTED = "not in 123RF’s list of files taken in from FTP: look there, or upload it again";
const EMPTY = "nothing there so far, looking a little longer";
const worksOn = (why) => `123RF lists it under “Upload unsuccessful” and still works on it: “${why}”`;
const refusedWords = (why) => `123RF did not take it in from FTP${why === "" ? "" : `: “${why}”`}`;

const WORKING = /process queue|in (the |a )?queue|(still|being) process|ve frontě|se zpracováv/i, FAILED = /fail|error|invalid|unable|cannot|could ?n[o’']t|could not|chyb|nelze|nepoda|nezda/i;
/**
 * In its list "Upload unsuccessful" 123RF also names files it has taken and still works on: "Vector is in process queue now." (user,
 * 2026-12-30). Those come later. The Czech words are a guess; words the robot does not know count as a refusal and are told.
 */
export const inWork = (why) => WORKING.test(why) && !FAILED.test(why);

/** A file of its list, as the tally knows it. */
export const idOf = (name) => `ftp:${name}`;

/** An unsuccessful file as the app is told of it: 123RF's words, and whether it still works on it. */
export const unsuccessful = ({ name, why }) => (inWork(why) ? { name, why: worksOn(why), unsuccessful: "queue" } : { name, why: refusedWords(why), unsuccessful: "refused" });

/** … as a file that is not in Draft. */
export function noteUnsuccessful(o, file) {
  const told = unsuccessful(file);
  o.tally.stuck({ id: idOf(file.name), name: file.name, reason: told.why, away: true, unsuccessful: told.unsuccessful });
}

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
/** 123RF names files, taken in or not. */
const some = (queue) => queue !== null && queue.names.length + queue.refused.length > 0;

/** 123RF says so; or it says a word the robot does not know, and all files it counts have stood in the list for a while. */
function through(queue, quiet, o) {
  if (!some(queue)) return false;
  return queue.done || (!queue.working && quiet >= o.settleMs && queue.names.length + queue.refused.length >= queue.total);
}

/** The page as this run means it: without the files of earlier uploads. */
const own = (seen, o) => ({ ...seen, queue: ownQueue(seen.queue, o) });

/**
 * Waits while the list grows: `{ screen, names, refused: [{ name, why }] }`, without names when 123RF has nothing to take in. When the person
 * pressed Proceed in the window themselves, Manage Content is there and the names are those last seen.
 */
async function readList(page, o) {
  let last = "", since = Date.now(), list = null, ended = false;
  const seen = own(await lookCalm(page, (raw) => {
    const r = own(raw, o);
    const now = JSON.stringify([r.screen, r.queue]);
    if (now !== last) { last = now; since = Date.now(); }
    if (some(r.queue)) { list = r.queue; o.tally.set({ taken: new Set([...o.taken, ...list.names]).size, name: "" }); }
    else if (list === null) o.tally.set({ name: EMPTY });
    const quiet = Date.now() - since;
    ended = through(r.queue, quiet, o);
    return ended || quiet >= (some(r.queue) ? o.queueMs : o.idleMs);
  }, 24 * 3_600_000, o), o);
  if (listOf(seen).length > 0 && !ended) throw new StopRun("page", `123RF’s upload queue did not finish: it still says “${seen.queue.status}”`);
  const shown = seen.screen === "manage" ? list : seen.queue;
  return { screen: seen.screen, names: shown?.names ?? [], refused: shown?.refused ?? [] };
}

/**
 * The list, looked at again with "Refresh FTP" while files of the app are missing in it. `rest` = how many should be in it
 * (null = not known): files that 123RF brought to Draft by itself are not missing, and Draft shows no names. `again`: it was full before.
 */
async function fullList(page, { sent, rest, again }, o) {
  for (let i = 0; ; i += 1) {
    const { screen, names, refused } = await readList(page, o), listed = [...names, ...refused.map((file) => file.name)];
    const missing = missingOf(sent, listed), short = rest === null ? missing.length : rest - listed.length;
    const enough = listed.length === 0 ? again || i >= 1 : missing.length === 0 || short <= 0 || i >= o.refreshes;
    if (enough || screen !== "queue") return { screen, names, refused, missing: missing.length <= short ? missing : [] };
    checkCancel(o);
    await page.refresh();
    await sleep(o.refreshMs, o.signal);
  }
}

/** Proceed: 123RF brings the files of its list to Draft. */
async function proceed(page, screen, names, o) {
  if (screen !== "manage") await go(page, page.proceed, "manage", "Proceed", o);
  for (const name of names) o.taken.add(name);
  o.tally.done("proceed");
  o.phase("arriving");
  await sleep(o.proceedMs, o.signal);
  checkCancel(o);
}

/**
 * Takes the files in from the FTP folder: `{ names, working: [{ name, why }], refused }`, those taken in now, those 123RF still works on,
 * and those it does not take. The last two stand under its "Upload unsuccessful"; the app marks them for a second attempt. No names = there was nothing to take in, and nothing was agreed to.
 */
export async function takeIn(page, { sent, rest, again = false }, o) {
  await toUpload(page, o);
  checkCancel(o);
  o.phase("queue");
  await page.viaFtp();
  if (await look(page, (r) => r.screen === "queue", o.idleMs, o) === null) await page.viaFtp();
  const { screen, names, refused: bad, missing } = await fullList(page, { sent, rest, again }, o);
  o.tally.done("via-ftp");
  if (names.length + bad.length > 0) o.tally.done("queue");
  const refused = bad.filter((file) => !inWork(file.why)), working = bad.filter((file) => inWork(file.why));
  for (const name of [...names, ...working.map((file) => file.name)]) o.tally.freed(idOf(name)); // what an earlier look said is over
  for (const file of refused) noteUnsuccessful(o, file);
  for (const name of missing) o.tally.stuck({ id: idOf(name), name, reason: NOT_LISTED, away: true });
  if (names.length > 0) await proceed(page, screen, names, o);
  return { names, working, refused: refused.map((file) => file.name) };
}
