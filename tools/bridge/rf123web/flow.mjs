// flow.mjs — "submit what I uploaded over FTP" on 123RF, against an abstract page (page.mjs),
// so it is proven without 123RF. First what already waits in Draft is sent; when that is all the app
// uploaded, the run is over. Else the user's own six steps (2026-12-26): take the files in from the FTP
// folder and check the list (folder.mjs), wait for them in Draft (arrive.mjs), select all on the page and
// submit (send.mjs). Nothing is deleted, and nothing in a file is changed.

import { failureOf } from "../webdriver/session.mjs";
import { createTally } from "../webdriver/tally.mjs";
import { bringIn, seen, sendAsTheyCome } from "./arrive.mjs";
import { idOf } from "./folder.mjs";
import { DEFAULTS, openDraft } from "./look.mjs";
import { sendAll } from "./send.mjs";

const LATE = "taken in from FTP, but not in tab Draft yet: start this again in a few minutes";
const worksOn = (why) => `123RF lists it under “Upload unsuccessful” and still works on it: “${why}”`;
const NOWHERE = "uploaded from here, but neither in 123RF’s FTP folder nor in tab Draft: sent by hand before, or 123RF still works on it";

/**
 * What should have gone and is nowhere may only be slow, so it is counted at the very end; answers `{ late, nowhere }`. What stands
 * under "Upload unsuccessful" now is not awaited: the app sends it a second time (user, 2026-12-30). It may still turn up in Draft
 * (123RF works on it, or its words were ones the robot does not know), so the next run counts it as `nowhere`.
 */
function noteMissing(o) {
  const { submitted, inNew, stuck } = o.tally.result(), here = submitted + (inNew ?? 0);
  const works = o.working.length, late = Math.max(0, o.known - here - works), named = stuck.filter((file) => file.away === true).length;
  const nowhere = Math.max(0, (o.due ?? 0) - Math.max(o.known, here) - named);
  for (let i = 0; i < late + nowhere; i += 1) o.tally.stuck({ id: `late:${i}`, name: "", reason: i < late ? LATE : NOWHERE, away: true });
  for (const { name, why } of o.working) o.tally.stuck({ id: idOf(name), name, reason: worksOn(why), away: true, unsuccessful: "queue" });
  return { late, nowhere: nowhere + works + o.refused.size };
}

/** Back from an empty FTP folder: 123RF may have taken the files out by itself and still work on them. */
async function waitForRest(page, trial, o) {
  if ((o.due ?? 0) <= seen(o) || (trial && o.waiting > 0)) return;
  await sendAsTheyCome(page, { target: o.due, ms: o.restMs, trial }, o);
}

async function work(page, want, trial, o) {
  const before = await openDraft(page, 1, o);
  o.known = before.counts.draft;
  const all = o.due > 0 && o.known >= o.due + o.maybe;
  // Ready files do not wait behind a look into an FTP folder that may be empty. A test run sends nothing, so one round is enough.
  if (all || !trial) await sendAll(page, before, trial, o);
  if (all) return;
  o.tally.set({ round: 0, onPage: 0 });
  if (await bringIn(page, want.sent, trial, o)) return;
  await sendAll(page, await openDraft(page, 1, o), trial, o);
  await waitForRest(page, trial, o);
}

/** The newest upload this run knew, and how many files are left of all up to it; null = the app keeps what it has. */
function settledOf(want, o, missing) {
  const at = want.sent.reduce((last, file) => Math.max(last, file.at), 0), { submitted, inNew } = o.tally.result();
  if (missing !== null) return { at, left: (inNew ?? 0) + missing.late, maybe: missing.nowhere };
  return o.due === null ? null : { at, left: Math.max(0, Math.max(o.due - o.refused.size, o.known) - submitted), maybe: o.maybe + o.refused.size };
}

/**
 * Runs the whole job. `want` = { sent: [{ name, at }] of the app's upload history, due: how many icons of it are
 * not submitted yet (null = not known), maybe: how many more may turn up in Draft from before, stopBeforeSubmit }.
 * Always answers with what was done, also when it stopped; `asked` holds the pop-ups the person had to answer.
 */
export async function runRf123Submit(page, want, options = {}) {
  const tally = createTally(options.onProgress, { taken: 0 });
  const o = { ...DEFAULTS, ...options, tally, phase: tally.phase, asked: [], waiting: null, due: want.due ?? null, maybe: want.maybe ?? 0, known: 0, taken: new Set(), working: [], refused: new Set() };
  const trial = want.stopBeforeSubmit === true;
  try {
    await work(page, want, trial, o);
    const missing = noteMissing(o);
    return { ok: true, trial, asked: o.asked, due: o.due, settled: trial ? null : settledOf(want, o, missing), ...tally.result() };
  } catch (err) {
    const done = tally.result();
    return { ok: false, trial, asked: o.asked, due: o.due, settled: trial ? null : settledOf(want, o, null), ...failureOf(err, done.steps, o.site, "123RF"), ...done };
  }
}
