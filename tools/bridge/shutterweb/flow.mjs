// flow.mjs — "submit the files I uploaded" on Shutterstock, against an abstract page
// (page.mjs), so it is proven without Shutterstock. One round = one page of the tab Not
// submitted: fill in what is missing (fill.mjs) → submit (send.mjs) → load again. Only
// files the app knows are touched; the others stay, named with the reason. Nothing is deleted.

import { failureOf } from "../webdriver/session.mjs";
import { createTally } from "../webdriver/tally.mjs";
import { checkCancel, StopRun } from "../webdriver/waits.mjs";
import { setForAll } from "./bulk.mjs";
import { fillFile, nameOver, TOO_SHORT } from "./fill.mjs";
import { DEFAULTS, openPage } from "./look.mjs";
import { sendPage } from "./send.mjs";

const UNKNOWN = "Shutterstock still says “Needs attention” after the category was set: its title or keywords are missing — open the folder it came from in the app and start again, or add them there by hand";
/** So many files in a row that could not be filled in, and none before that could: the page is not as expected. */
const GIVE_UP = 3;

/** The name the app gave the file: Random batches put a number in front of it. */
const ownName = (name) => name.replace(/^\d{4}-/, "").toLowerCase();

/** A file still incomplete after the category: its texts from the open list, or null, or why not. */
async function complete(page, card, want, at, o) {
  // Without a list there is nothing to look a name up in: a card's cut name will do.
  const name = card.unsure && o.files.size > 0 ? await nameOver(page, card, o) : card.name;
  const file = o.files.get(ownName(name));
  const reason = file === undefined ? UNKNOWN : await fillFile(page, { id: card.id, name }, { file, category: want.category, at }, o);
  if (reason === null) { o.tally.filled({ name }); return null; }
  o.tally.stuck({ id: card.id, name, reason });
  return reason;
}

/** Sets the category for all, completes what still misses its texts, and answers the files that can go. */
async function preparePage(page, opened, want, o) {
  const shown = await setForAll(page, opened, want.category, o);
  const ready = shown.cards.filter((c) => !c.attention && !o.tally.isStuck(c.id));
  if (ready.length > 0) o.failed = -Infinity;
  for (const card of shown.cards.filter((c) => c.attention && !o.tally.isStuck(c.id))) {
    checkCancel(o);
    o.phase("filling");
    const reason = await complete(page, card, want, shown.page.n, o);
    if (reason === null) { ready.push(card); o.failed = -Infinity; continue; }
    if (reason !== TOO_SHORT && reason !== UNKNOWN) o.failed += 1;
    if (o.failed >= GIVE_UP) throw new StopRun("page", `the first ${GIVE_UP} files could not be filled in — ${reason}`);
  }
  if (ready.length > 0) o.tally.done("filled");
  return ready.map(({ id, name }) => ({ id, name }));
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
      if (want.stopBeforeSubmit === true || o.waiting === 0) return;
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
  const o = { ...DEFAULTS, ...options, tally, phase: tally.phase, files, asked: [], failed: 0, waiting: null };
  const trial = want.stopBeforeSubmit === true;
  try {
    await runRounds(page, want, o);
    return { ok: true, trial, asked: o.asked, ...tally.result() };
  } catch (err) {
    const done = tally.result();
    return { ok: false, trial, asked: o.asked, ...failureOf(err, done.steps, o.site, "Shutterstock"), ...done };
  }
}
