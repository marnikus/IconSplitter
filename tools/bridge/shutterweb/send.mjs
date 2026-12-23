// send.mjs — sends the ready files of one page: ticks them, presses Submit once, and
// counts what has left the tab after a fresh load. Only that is called "sent".

import { checkCancel, sleep, StopRun } from "../webdriver/waits.mjs";
import { look, openPage, tick } from "./look.mjs";

const NOT_TAKEN = "Shutterstock did not take it when it was submitted";

async function tickAll(page, shown, ids, o) {
  o.phase("choosing");
  for (const card of shown.cards) {
    checkCancel(o);
    if (card.picked !== ids.includes(card.id) && !await tick(page, card.id, !card.picked, o)) throw new StopRun("page", "a file could not be ticked on the Shutterstock page");
  }
  const right = (r) => r.cards.every((c) => c.picked === ids.includes(c.id)) && r.form !== null;
  if (await look(page, right, o.fieldMs, o) === null) throw new StopRun("page", "the ready files could not all be ticked");
  o.tally.done("chosen");
  // With several files the button says how many it would send.
  const ready = (r) => right(r) && r.form.canSubmit && (r.form.count === null || r.form.count === ids.length);
  if (await look(page, ready, o.fieldMs, o) === null) throw new StopRun("page", "Shutterstock’s Submit button cannot be pressed");
  o.tally.done("last-ready");
}

/** The ids still in the tab. A file above that left moves the others up; a new upload moves them down. */
async function stillThere(page, at, ids, o) {
  const here = new Set();
  for (let n = 1, of = 1; n <= Math.min(at + 1, of); n += 1) {
    const shown = await openPage(page, n, o);
    of = shown.page.of;
    for (const card of shown.cards) here.add(card.id);
  }
  return ids.filter((id) => here.has(id));
}

async function count(page, at, ids, o) {
  let left = await stillThere(page, at, ids, o);
  for (let i = 0; i < o.lagTries && left.length > 0; i += 1) {
    await sleep(o.lagMs, o.signal);
    left = await stillThere(page, at, ids, o);
  }
  o.tally.submitted(ids.length - left.length);
  if (left.length < ids.length) o.tally.done("counted");
  return left;
}

/** `files` = the ready ones ({ id, name }) of page `at`; a trial stops before the press. */
export async function sendPage(page, at, files, trial, o) {
  const shown = await openPage(page, at, o);
  const here = files.filter((f) => shown.cards.some((c) => c.id === f.id));
  if (here.length === 0) return;
  const ids = here.map((f) => f.id);
  await tickAll(page, shown, ids, o);
  if (trial) { o.tally.set({ tried: ids.length }); return; }
  checkCancel(o);
  o.phase("submitting");
  if (await page.submit(ids) === false) throw new StopRun("page", "Shutterstock’s Submit button cannot be pressed");
  o.tally.handed(ids.length);
  o.tally.done("last-sent");
  o.phase("verifying");
  let notice = "";
  await look(page, (r) => { notice = r.notice || notice; return ids.every((id) => !r.cards.some((c) => c.id === id)); }, o.sendMs, o);
  const left = await count(page, at, ids, o);
  for (const file of here.filter((f) => left.includes(f.id))) o.tally.refused({ ...file, reason: notice === "" ? NOT_TAKEN : `${NOT_TAKEN}: ${notice}` });
}
