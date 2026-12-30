// look.mjs — how the 123RF run looks at the page, loads tab Draft, and ticks files.

import { createLook } from "../webdriver/looking.mjs";
import { waitSignedIn } from "../webdriver/session.mjs";
import { checkCancel, noAnswer, PERSON_MS, StopRun } from "../webdriver/waits.mjs";

export const DEFAULTS = Object.freeze({
  pollMs: 400, calmReads: 3, loginMs: PERSON_MS, humanMs: PERSON_MS, loadMs: 60_000, emptyMs: 6_000, reopenMs: 8_000, arriveMs: 15_000,
  // Draft is loaded so often before it counts as not loading.
  loads: 3,
  // One press on the way to the queue; a queue with files that stands still: for ever, or with all files and a word the robot does
  // not know; one that stays empty; between two looks into the FTP folder.
  stepMs: 30_000, queueMs: 600_000, settleMs: 25_000, idleMs: 20_000, refreshMs: 15_000, refreshes: 4,
  // The files need 1 to 3 minutes to come to Draft (user, 2026-12-26): it is loaded again until none has come for ten: on that
  // day 123RF was still "Processing 1 of 1" when a shorter wait gave up. A load right after Proceed could cut off what its page sends.
  proceedMs: 20_000, reloadMs: 20_000, draftMs: 600_000,
  // Some are there and no more came for a minute: those go now. None came for three: 123RF's list is asked what became of the others
  // (2026-12-30: two of 12 vectors stood "in process queue" for more than 15 minutes, and the ten that were ready had waited for them).
  partMs: 60_000, lookMs: 180_000,
  // The same when the FTP folder was empty: the files are there within the user's 3 minutes, or they were sent before.
  restMs: 180_000,
  fieldMs: 30_000, barMs: 4_000, againMs: 5_000, tickMs: 100, sendMs: 60_000, lagMs: 4_000, lagTries: 4, maxRounds: 200,
});

/** After the sign-in 123RF shows its home page. The contributor pages build themselves: an empty one is no sign-in page yet. */
const SITE = { name: "123RF", elsewhere: (r) => r.onSite && r.home, arriving: (r) => r.onSite && r.path.startsWith("/contributor") };

export const { look, lookCalm } = createLook("123RF");

/** True once files are shown; an empty tab only after a while, for the list arrives late. */
function filled(o) {
  let since = null;
  return (r) => {
    const ready = r.screen === "manage" && r.onTab;
    if (!ready || r.counts.draft !== 0 || r.cards.length > 0) since = null;
    if (!ready || r.counts.draft === null) return false;
    if (r.counts.draft > 0 || r.cards.length > 0) return r.cards.length > 0;
    since ??= Date.now();
    return Date.now() - since >= o.emptyMs;
  };
}

/** What a tab that did not get ready showed: the only clue afterwards. */
function notReady(last) {
  const n = last?.screen === "manage" ? last.counts.draft : null;
  return `123RF’s tab Draft did not finish loading: it ${n === null ? "shows no number of files" : `says ${n} ${n === 1 ? "file" : "files"}, but shows none`}`;
}

/** The page, read once more when Chrome gave no answer in its time: a look changes nothing. A press is never repeated by this. */
export const patient = (page) => ({
  ...page,
  read: async () => {
    try {
      return await page.read();
    } catch (err) {
      if (!noAnswer(err)) throw err;
      return page.read();
    }
  },
});

async function loadOnce(page, o, phase) {
  await page.open();
  await waitSignedIn(page, o, SITE);
  o.tally.done("signed-in");
  o.phase(phase);
  const ready = filled(o);
  let last = null;
  const shown = await lookCalm(page, (r) => { last = r; return ready(r); }, o.loadMs, o);
  if (shown === null) return { shown, why: notReady(last) };
  o.tally.done("opened");
  o.tally.inNew(shown.counts.draft);
  o.waiting = shown.counts.draft;
  return { shown, why: "" };
}

/**
 * Loads tab Draft once. `shown` = its calm reading; null when it did not get ready, and `why`. A page that gives no answer is one
 * that is not ready: once in a hundred loads must not end a run whose files are all sent (live, 2026-12-30).
 */
export async function loadDraft(page, o, phase) {
  try {
    return await loadOnce(page, o, phase);
  } catch (err) {
    if (!noAnswer(err)) throw err;
    return { shown: null, why: `123RF’s tab Draft did not answer: ${err.message}` };
  }
}

/** Loads tab Draft, again when it does not get ready, and goes to page `n`; null when that page did not open. */
export async function openDraft(page, n, o, phase = "loading") {
  let { shown, why } = await loadDraft(page, o, phase);
  for (let i = 1; i < o.loads && shown === null; i += 1) ({ shown, why } = await loadDraft(page, o, phase));
  if (shown === null) throw new StopRun("page", why);
  if (n === 1) return shown;
  await page.goTo(n);
  const first = shown.cards[0]?.id;
  return lookCalm(page, (r) => r.page.n === n && r.cards.length > 0 && r.cards[0].id !== first, o.stepMs, o);
}

const some = (r) => r.cards.length > 0;
const SELECT_TRIES = 3;

/** Ticks exactly these files: 123RF's own "Select all on this page", then off what is not meant (user: "select all on page"). */
export async function tickExactly(page, ids, o) {
  const quick = { ...o, pollMs: Math.min(o.pollMs, o.tickMs) };
  const right = (r) => some(r) && r.cards.every((c) => c.picked === ids.includes(c.id));
  let shown = await look(page, some, o.fieldMs, o);
  for (let i = 0; i < SELECT_TRIES && shown !== null && !right(shown) && !shown.cards.every((c) => c.picked); i += 1) {
    checkCancel(o);
    await page.selectAll();
    shown = await look(page, (r) => some(r) && r.cards.every((c) => c.picked), o.barMs, quick) ?? await look(page, some, o.fieldMs, o);
  }
  for (const card of shown?.cards ?? []) {
    if (card.picked === ids.includes(card.id)) continue;
    checkCancel(o);
    await page.toggle(card.id);
    if (await look(page, (r) => r.cards.find((c) => c.id === card.id)?.picked !== card.picked, o.againMs, quick) === null) throw new StopRun("page", `the file ${card.id} could not be ticked on the 123RF page`);
  }
  if (await look(page, right, o.fieldMs, o) === null) throw new StopRun("page", "the files could not all be ticked on the 123RF page");
}
