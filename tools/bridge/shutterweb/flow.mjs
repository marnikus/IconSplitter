// flow.mjs — "submit the files I uploaded" on Shutterstock, against an abstract page
// (page.mjs), so it is proven without Shutterstock. One round = one page of the tab Not
// submitted: fill in what is missing (fill.mjs) → submit (send.mjs) → load again. Only
// files the app knows are touched; the others stay, named with the reason. Nothing is deleted.

import { failureOf } from "../webdriver/session.mjs";
import { createTally } from "../webdriver/tally.mjs";
import { checkCancel, StopRun } from "../webdriver/waits.mjs";
import { fillFile, nameOver, TOO_SHORT } from "./fill.mjs";
import { DEFAULTS, openPage } from "./look.mjs";
import { sendPage } from "./send.mjs";

const UNKNOWN = "the open folder has no icon with this file name and accepted metadata";
/** So many files in a row that could not be filled in, and none before that could: the page is not as expected. */
const GIVE_UP = 3;

/** The name the app gave the file: Random batches put a number in front of it. */
const ownName = (name) => name.replace(/^\d{4}-/, "").toLowerCase();

/** Fills in what is missing on this page and answers the files that can go. */
async function preparePage(page, shown, want, o) {
  o.phase("filling");
  const ready = [];
  for (const card of shown.cards) {
    checkCancel(o);
    if (o.tally.isStuck(card.id)) continue;
    const { id, attention } = card, name = card.unsure ? await nameOver(page, card, o) : card.name;
    const file = o.files.get(ownName(name));
    if (file === undefined) { o.tally.stuck({ id, name, reason: UNKNOWN }); continue; }
    const reason = attention ? await fillFile(page, { id, name }, { file, category: want.category, at: shown.page.n }, o) : null;
    if (reason === null) {
      ready.push({ id, name });
      if (attention) { o.tally.filled({ name }); o.failed = -Infinity; }
      continue;
    }
    o.tally.stuck({ id, name, reason });
    if (reason !== TOO_SHORT) o.failed += 1;
    if (o.failed >= GIVE_UP) throw new StopRun("page", `the first ${GIVE_UP} files could not be filled in — ${reason}`);
  }
  if (ready.length > 0) o.tally.done("filled");
  return ready;
}

async function runRounds(page, want, o) {
  let n = 1;
  for (let round = 1; round <= o.maxRounds; round += 1) {
    const shown = await openPage(page, n, o);
    if (shown.cards.length === 0) return;
    o.tally.set({ round, page: n, onPage: shown.cards.length, ...(round === 1 ? { total: shown.images } : {}) });
    const ready = await preparePage(page, shown, want, o);
    o.tally.set({ ready: ready.length });
    if (ready.length > 0) {
      await sendPage(page, n, ready, want.stopBeforeSubmit === true, o);
      if (want.stopBeforeSubmit === true) return;
      n = 1;
    } else if (n >= shown.page.of) return;
    else n += 1;
  }
}

/**
 * Runs the whole job. `want` = { category, files: [{ name, description, keywords }],
 * stopBeforeSubmit }. Always answers with what was done, also when it stopped; `asked`
 * holds the pop-ups the person had to answer.
 */
export async function runShutterSubmit(page, want, options = {}) {
  const tally = createTally(options.onProgress, { filled: 0 });
  const files = new Map(want.files.map((f) => [f.name.toLowerCase(), f]));
  const o = { ...DEFAULTS, ...options, tally, phase: tally.phase, files, asked: [], failed: 0 };
  const trial = want.stopBeforeSubmit === true;
  try {
    await runRounds(page, want, o);
    return { ok: true, trial, asked: o.asked, ...tally.result() };
  } catch (err) {
    const done = tally.result();
    return { ok: false, trial, asked: o.asked, ...failureOf(err, done.steps, o.site, "Shutterstock"), ...done };
  }
}
