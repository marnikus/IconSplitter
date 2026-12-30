// send.mjs — sends the files of tab Draft, page by page: selects them, presses Submit once, and
// counts what has left the tab after a fresh load. Only that is called "sent".

import { checkCancel, sleep, StopRun } from "../webdriver/waits.mjs";
import { look, lookCalm, openDraft, tickExactly } from "./look.mjs";

const INCOMPLETE = "its title, description or keywords are not complete on 123RF: add them there, then submit it";
const NOT_TAKEN = "123RF left it in Draft when it was submitted: look at it there";
const DEAD = "123RF’s Submit button cannot be pressed";

/** Selects them; answers the page as it is right before Submit. */
async function choose(page, ids, o) {
  o.phase("choosing");
  await tickExactly(page, ids, o);
  o.tally.done("chosen");
  const ready = (r) => r.submit !== null && r.submit.can && (r.submit.count === null || r.submit.count === ids.length);
  const shown = await look(page, ready, o.fieldMs, o);
  if (shown === null) throw new StopRun("page", DEAD);
  o.tally.done("last-ready");
  return shown;
}

/** The ids still in the tab. Files above that left move the others up; new ones move them down. */
async function stillThere(page, at, ids, o) {
  const here = new Set();
  for (let n = 1, of = 1; n <= Math.min(at + 1, of); n += 1) {
    const shown = await openDraft(page, n, o, "verifying");
    if (shown === null) break;
    of = shown.page.of;
    for (const card of shown.cards) here.add(card.id);
  }
  return ids.filter((id) => here.has(id));
}

async function count(page, at, ids, o) {
  let left = await stillThere(page, at, ids, o);
  // Many files leave the tab in parts: looked at again while there are fewer each time.
  for (let i = 0; i < o.lagTries && left.length > 0;) {
    await sleep(o.lagMs, o.signal);
    const now = await stillThere(page, at, ids, o);
    i = now.length < left.length ? 0 : i + 1;
    left = now;
  }
  o.tally.submitted(ids.length - left.length);
  if (left.length < ids.length) o.tally.done("counted");
  return left;
}

/** Something only an answer to Submit brings: another message, a smaller number, files gone. A load before it could cut Submit off. */
async function answerTo(page, before, ids, o) {
  const fewer = (r) => r.counts.draft !== null && r.counts.draft < before.counts.draft;
  await lookCalm(page, (r) => (r.notice !== "" && r.notice !== before.notice) || fewer(r) || !ids.every((id) => r.cards.some((c) => c.id === id)), o.sendMs, o);
}

/** `cards` = the files of page `at` that are meant; a trial stops before the press. */
async function sendPage(page, at, cards, trial, o) {
  const ids = cards.map((c) => c.id);
  const before = await choose(page, ids, o);
  if (trial) { o.tally.set({ tried: ids.length }); return; }
  checkCancel(o);
  o.phase("submitting");
  if (await page.submit(ids) === false) throw new StopRun("page", DEAD);
  o.tally.handed(ids.length);
  o.tally.done("last-sent");
  o.phase("verifying");
  await answerTo(page, before, ids, o);
  const left = await count(page, at, ids, o);
  for (const card of cards.filter((c) => left.includes(c.id))) o.tally.refused({ id: card.id, name: card.id, reason: card.complete ? NOT_TAKEN : INCOMPLETE });
}

/** Page by page. A page with nothing but files 123RF did not take is passed over. */
export async function sendAll(page, first, trial, o) {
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
