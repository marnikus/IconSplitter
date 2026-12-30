// counts.mjs — the look of ⏱ Auto upload at 123RF (2026-12-26): how many files are in review
// (tab Pending) and how many wait in tab Draft. Both numbers stand on one page; nothing is
// pressed. A number that was not read for certain is null, and the run is then not ok: nobody
// may upload on a guess.

import { failureOf } from "../webdriver/session.mjs";
import { createTally } from "../webdriver/tally.mjs";
import { sleep, StopRun } from "../webdriver/waits.mjs";
import { DEFAULTS, look, openDraft, patient } from "./look.mjs";

/** Looks before two in a row must have agreed. */
const LOOKS = 5;

/** The page shows 0 before its numbers come: believed is only what is the same a while later. */
async function certain(page, first, o) {
  let last = first;
  for (let i = 0; i < LOOKS; i += 1) {
    await sleep(o.emptyMs, o.signal);
    const next = await look(page, (r) => r.screen === "manage" && r.counts.draft !== null && r.counts.pending !== null, o.fieldMs, o);
    if (next === null) throw new StopRun("page", "123RF did not tell how many files are in tab Pending");
    if (next.counts.pending === last.pending && next.counts.draft === last.draft) return next.counts;
    last = next.counts;
  }
  throw new StopRun("page", "the numbers of 123RF’s tabs could not be read for certain");
}

export async function runRf123Counts(tab, _want, options = {}) {
  const page = patient(tab);
  const tally = createTally(options.onProgress, {});
  const o = { ...DEFAULTS, ...options, tally, phase: tally.phase, asked: [], waiting: null };
  const steps = () => tally.result().steps;
  try {
    const { pending, draft } = await certain(page, (await openDraft(page, 1, o)).counts, o);
    return { ok: true, inReview: pending, inNew: draft, blocked: null, steps: steps() };
  } catch (err) {
    return { ok: false, ...failureOf(err, steps(), o.site, "123RF"), inReview: null, inNew: null, blocked: null, steps: steps() };
  }
}
