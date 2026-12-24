// counts.mjs — the look of ⏱ Auto upload at Shutterstock (2026-12-24): how many files are
// in review (tab Pending) and how many wait in tab Not submitted. Both stand on one page;
// nothing is pressed. A number that was not read is null, and the run is then not ok:
// nobody may upload on a guess.

import { failureOf } from "../webdriver/session.mjs";
import { createTally } from "../webdriver/tally.mjs";
import { StopRun } from "../webdriver/waits.mjs";
import { DEFAULTS, look, openPage } from "./look.mjs";

/** Looks at the same page before two of them must have agreed. */
const LOOKS = 6;

/** A number read from a picture is believed only when it was read the same in two sizes (`page.again` = take the next size). */
async function certain(page, first, o) {
  if (page.again === undefined) return first;
  let last = first;
  for (let i = 0; i < LOOKS; i += 1) {
    page.again();
    const next = await look(page, (r) => r.onTab, o.fieldMs, o);
    if (next !== null && next.pending !== null && next.pending === last.pending && next.images === last.images) return next;
    last = next ?? last;
  }
  throw new StopRun("page", "the numbers of the tabs could not be read for certain");
}

export async function runShutterCounts(page, _want, options = {}) {
  const tally = createTally(options.onProgress, {});
  const o = { ...DEFAULTS, ...options, tally, phase: tally.phase, asked: [] };
  const steps = () => tally.result().steps;
  try {
    const { pending, images } = await certain(page, await openPage(page, 1, o), o);
    if (pending === null) throw new StopRun("page", "Shutterstock did not tell how many files are in tab Pending");
    return { ok: true, inReview: pending, inNew: images, blocked: null, steps: steps() };
  } catch (err) {
    return { ok: false, ...failureOf(err, steps(), o.site, "Shutterstock"), inReview: null, inNew: null, blocked: null, steps: steps() };
  }
}
