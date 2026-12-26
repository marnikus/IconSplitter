// flow.mjs — "submit what I uploaded over FTP" on 123RF, against an abstract page (page.mjs),
// so it is proven without 123RF. The user's own six steps (2026-12-26), after what already
// waits in Draft was sent: take the files in from the FTP folder and check the list (folder.mjs), wait for them in Draft, select all on
// the page and submit (send.mjs). Nothing is deleted, and nothing in a file is changed.

import { failureOf } from "../webdriver/session.mjs";
import { createTally } from "../webdriver/tally.mjs";
import { takeIn, waitForDraft } from "./folder.mjs";
import { DEFAULTS, openDraft } from "./look.mjs";
import { sendPage } from "./send.mjs";

const LATE = "taken in from FTP, but not in tab Draft yet: start this again in a few minutes";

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

/** `goal` = all files that should have gone. What was taken in and is neither sent nor in Draft may only be slow, so it is counted at the very end. */
function noteLate(goal, tally) {
  const { submitted, inNew } = tally.result();
  for (let i = 0; inNew !== null && i < goal - submitted - inNew; i += 1) tally.stuck({ id: `late:${i}`, name: "", reason: LATE, away: true });
}

async function work(page, want, trial, o) {
  const before = await openDraft(page, 1, o);
  // Ready files do not wait behind a look into an FTP folder that may be empty. A test run sends nothing, so one round is enough.
  if (!trial && before.cards.length > 0) await sendAll(page, before, trial, o);
  o.tally.set({ round: 0, onPage: 0 });
  const { submitted } = o.tally.result(), left = o.waiting;
  const taken = await takeIn(page, want.sent, o);
  const shown = taken > 0 ? await waitForDraft(page, left + taken, taken, o) : await openDraft(page, 1, o);
  await sendAll(page, shown, trial, o);
  noteLate(submitted + left + taken, o.tally);
}

/**
 * Runs the whole job. `want` = { sent: [{ name, at }] of the app's upload history,
 * stopBeforeSubmit }. Always answers with what was done, also when it stopped; `asked`
 * holds the pop-ups the person had to answer.
 */
export async function runRf123Submit(page, want, options = {}) {
  const tally = createTally(options.onProgress, { taken: 0 });
  const o = { ...DEFAULTS, ...options, tally, phase: tally.phase, asked: [], waiting: null };
  const trial = want.stopBeforeSubmit === true;
  try {
    await work(page, want, trial, o);
    return { ok: true, trial, asked: o.asked, ...tally.result() };
  } catch (err) {
    const done = tally.result();
    return { ok: false, trial, asked: o.asked, ...failureOf(err, done.steps, o.site, "123RF"), ...done };
  }
}
