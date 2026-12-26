// flow.mjs — "submit what I uploaded over FTP" on 123RF, against an abstract page (page.mjs),
// so it is proven without 123RF. First what already waits in Draft is sent; when that is all the app
// uploaded, the run is over. Else the user's own six steps (2026-12-26): take the files in from the FTP
// folder and check the list (folder.mjs), wait for them in Draft, select all on the page and submit
// (send.mjs). Nothing is deleted, and nothing in a file is changed.

import { failureOf } from "../webdriver/session.mjs";
import { createTally } from "../webdriver/tally.mjs";
import { takeIn, waitForDraft } from "./folder.mjs";
import { DEFAULTS, openDraft } from "./look.mjs";
import { sendPage } from "./send.mjs";

const LATE = "taken in from FTP, but not in tab Draft yet: start this again in a few minutes";
const NOWHERE = "uploaded from here, but neither in 123RF’s FTP folder nor in tab Draft: sent by hand before, or 123RF still works on it";

/** Page by page. A page with nothing but files 123RF did not take is passed over. */
async function sendAll(page, first, trial, o) {
  let shown = first;
  const total = o.tally.result().submitted + first.counts.draft;
  for (let round = 1, n = 1; round <= o.maxRounds && shown !== null && shown.cards.length > 0; round += 1) {
    o.tally.set({ round, page: n, onPage: shown.cards.length, total });
    const cards = shown.cards.filter((c) => !o.tally.isStuck(c.id));
    if (cards.length > 0) {
      await sendPage(page, n, cards, trial, o);
      if (trial || o.waiting === 0) return;
      n = 1;
    } else if (n >= shown.page.of) return;
    else n += 1;
    shown = await openDraft(page, n, o);
  }
}

/** Files of this run that are gone from Draft, or in it now. */
const seen = (o) => o.tally.result().submitted + o.waiting;

/** What should have gone and is nowhere may only be slow, so it is counted at the very end; answers `{ late, nowhere }`. */
function noteMissing(o) {
  const { submitted, inNew, stuck } = o.tally.result(), here = submitted + (inNew ?? 0);
  const late = Math.max(0, o.known - here), named = stuck.filter((file) => file.away === true).length;
  const nowhere = Math.max(0, (o.due ?? 0) - Math.max(o.known, here) - named);
  for (let i = 0; i < late + nowhere; i += 1) o.tally.stuck({ id: `late:${i}`, name: "", reason: i < late ? LATE : NOWHERE, away: true });
  return { late, nowhere };
}

/** Back from an empty FTP folder: 123RF may have taken the files out by itself and still work on them. */
async function waitForRest(page, trial, o) {
  const rest = (o.due ?? 0) - seen(o);
  if (rest <= 0 || (trial && o.waiting > 0)) return;
  await sendAll(page, await waitForDraft(page, { goal: o.waiting + rest, coming: rest, ms: o.restMs }, o), trial, o);
}

async function work(page, want, trial, o) {
  const before = await openDraft(page, 1, o);
  o.known = before.counts.draft;
  const all = o.due > 0 && o.known >= o.due + o.maybe;
  // Ready files do not wait behind a look into an FTP folder that may be empty. A test run sends nothing, so one round is enough.
  if (all || !trial) await sendAll(page, before, trial, o);
  if (all) return;
  o.tally.set({ round: 0, onPage: 0 });
  const taken = await takeIn(page, want.sent, o.due === null ? null : Math.max(0, o.due - seen(o)), o);
  o.known = seen(o) + taken;
  const shown = taken > 0 ? await waitForDraft(page, { goal: o.waiting + taken, coming: taken, ms: o.draftMs }, o) : await openDraft(page, 1, o);
  await sendAll(page, shown, trial, o);
  if (taken === 0) await waitForRest(page, trial, o);
}

/** The newest upload this run knew, and how many files are left of all up to it; null = the app keeps what it has. */
function settledOf(want, o, missing) {
  const at = want.sent.reduce((last, file) => Math.max(last, file.at), 0), { submitted, inNew } = o.tally.result();
  if (missing !== null) return { at, left: (inNew ?? 0) + missing.late, maybe: missing.nowhere };
  return o.due === null ? null : { at, left: Math.max(0, Math.max(o.due, o.known) - submitted), maybe: o.maybe };
}

/**
 * Runs the whole job. `want` = { sent: [{ name, at }] of the app's upload history, due: how many icons of it are
 * not submitted yet (null = not known), maybe: how many more may turn up in Draft from before, stopBeforeSubmit }.
 * Always answers with what was done, also when it stopped; `asked` holds the pop-ups the person had to answer.
 */
export async function runRf123Submit(page, want, options = {}) {
  const tally = createTally(options.onProgress, { taken: 0 });
  const o = { ...DEFAULTS, ...options, tally, phase: tally.phase, asked: [], waiting: null, due: want.due ?? null, maybe: want.maybe ?? 0, known: 0 };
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
