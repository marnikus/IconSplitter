// arrive.mjs — the way of the files into tab Draft, and what is sent of them meanwhile. 123RF works on some vectors for a quarter
// of an hour and more (user, 2026-12-30: "Vector is in process queue now."): those hold nothing back. What is ready goes at once,
// and 123RF's list of files is asked again what became of the others.

import { checkCancel, noAnswer, sleep, StopRun } from "../webdriver/waits.mjs";
import { takeIn } from "./folder.mjs";
import { loadDraft } from "./look.mjs";
import { sendAll } from "./send.mjs";

/** Files of this run that are gone from Draft, or in it now. */
export const seen = (o) => o.tally.result().submitted + o.waiting;

const stillWorks = (o) => (o.working.length > 0 ? ` · 123RF still works on ${o.working.length}` : "");

/**
 * Loads Draft again until it holds `goal` files, `coming` of them new; until some have come and no more for a while (`partMs`); or
 * until none has come for `ms`. While 123RF works on the files the tab may not get ready at all: that is no end, only "not yet"
 * (user, 2026-12-26: "it wait not enough").
 */
async function waitForDraft(page, { goal, coming, ms }, o) {
  const had = goal - coming, ends = (now) => (now > had ? Math.min(o.partMs, ms) : ms);
  let most = -1, since = Date.now();
  for (;;) {
    const { shown, why } = await loadDraft(page, o, "arriving"), now = shown?.counts.draft ?? -1;
    if (now > had) o.tally.done("arrived");
    if (now > most) { most = now; since = Date.now(); }
    const quiet = Date.now() - since;
    if (shown !== null && (now >= goal || quiet >= ends(now))) return shown;
    if (shown === null && quiet >= Math.max(ms, o.draftMs)) throw new StopRun("page", why);
    o.tally.now(`${Math.max(0, most - had)} of ${coming}${stillWorks(o)}`);
    await sleep(o.reloadMs, o.signal);
    checkCancel(o);
  }
}

/** Sends what comes, also in parts, until `target` files were seen or none has come for `ms`. A test run sends nothing, so one round is enough. */
export async function sendAsTheyCome(page, { target, ms, trial }, o) {
  for (;;) {
    const had = seen(o), coming = Math.max(0, target - had);
    await sendAll(page, await waitForDraft(page, { goal: o.waiting + coming, coming, ms }, o), trial, o);
    if (trial || seen(o) <= had || seen(o) >= target) return;
  }
}

/** A later look that does not work is "not yet", like a tab that does not get ready: what was ready has been sent. */
async function lookOnceMore(page, sent, at, o) {
  try {
    await lookAtList(page, sent, at, o);
  } catch (err) {
    if (!at.again || !(err?.code === "page" || noAnswer(err))) throw err;
  }
}

/** One look into 123RF's list. Notes in `o` what it works on and what should be in Draft (`known`); `way` = the names on their way. */
async function lookAtList(page, sent, { base, way, again }, o) {
  const rest = o.due === null ? null : Math.max(0, o.due - base);
  const { names, working, refused } = await takeIn(page, { sent, rest: again ? 0 : rest, again }, o);
  for (const name of [...names, ...working.map((file) => file.name)]) { way.add(name); o.refused.delete(name); }
  for (const name of refused) { way.delete(name); o.refused.add(name); }
  o.working = working;
  o.known = base + way.size;
}

/**
 * From the FTP folder to review; false = there was nothing on its way. It ends when all were seen, or when none has come for `draftMs`:
 * then `o.working` holds the files 123RF still works on.
 */
export async function bringIn(page, sent, trial, o) {
  const base = seen(o), way = new Set();
  let news = Date.now();
  for (let again = false; ; again = true) {
    await lookOnceMore(page, sent, { base, way, again }, o);
    if (way.size === 0) return again;
    const had = seen(o);
    await sendAsTheyCome(page, { target: o.known, ms: o.lookMs, trial }, o);
    if (seen(o) >= o.known) o.working = [];
    if (trial || seen(o) >= o.known) return true;
    if (seen(o) > had) news = Date.now();
    else if (Date.now() - news >= o.draftMs) return true;
  }
}
