// look.mjs — how the Shutterstock run looks at the page: until something is true, and
// never past a pop-up it does not know. What such a pop-up asks was not known when this
// was built (2026-12-23), so it is never answered by guess: the person answers, in the
// window, and the run goes on. Its words are kept for the result (`o.asked`).

import { checkCancel, PERSON_MS, StopRun, until, untilCalm } from "../webdriver/waits.mjs";
import { waitSignedIn } from "../webdriver/session.mjs";

export const DEFAULTS = Object.freeze({
  pollMs: 400, calmReads: 3, loginMs: PERSON_MS, humanMs: PERSON_MS, loadMs: 60_000, emptyMs: 6_000, reopenMs: 8_000, arriveMs: 15_000,
  fieldMs: 30_000, wordMs: 2_500, againMs: 5_000, tickMs: 100, savedMs: 10_000, sendMs: 60_000, lagMs: 4_000, lagTries: 4, maxRounds: 500,
});

/** After the sign-in Shutterstock shows its home page. Its pages build themselves: an empty one is no sign-in page yet. */
const SITE = { name: "Shutterstock", elsewhere: (r) => r.onSite && r.home, arriving: (r) => r.onSite && !r.path.includes("/login") };
const NOBODY = "Shutterstock asked something in the browser window and nobody answered";

/** The person answers a pop-up. The step before it is then given its full time again. */
async function answered(page, dialog, o) {
  const before = o.tally.phaseNow();
  o.asked.push(dialog);
  o.phase("human");
  o.tally.now(dialog.text.slice(0, 160));
  if (await until(page.read, (r) => r.dialog === null, o.humanMs, o) === null) throw new StopRun("human", NOBODY);
  o.tally.done("human");
  o.phase(before);
}

async function lookWith(how, page, test, ms, o) {
  for (;;) {
    let dialog = null;
    const seen = await how(page.read, (r) => { dialog = r.dialog; return dialog !== null || test(r); }, ms, o);
    if (seen === null || dialog === null) return seen;
    await answered(page, dialog, o);
  }
}

/** The first reading that passes `test`; null after `ms`. */
export const look = (page, test, ms, o) => lookWith(until, page, test, ms, o);
/** The same, once the page has stopped changing. */
export const lookCalm = (page, test, ms, o) => lookWith(untilCalm, page, test, ms, o);

/** True once files are shown; an empty tab only after a while, for the list arrives late. */
function filled(o) {
  let since = null;
  return (r) => {
    if (!r.onTab || r.images !== 0 || r.cards.length > 0) since = null;
    if (!r.onTab || r.images === null) return false;
    if (r.images > 0 || r.cards.length > 0) return r.cards.length > 0;
    since ??= Date.now();
    return Date.now() - since >= o.emptyMs;
  };
}

/** Loads the tab and goes to page `n` (or the last one); answers its calm reading. */
export async function openPage(page, n, o) {
  await page.open();
  await waitSignedIn(page, o, SITE);
  o.tally.done("signed-in");
  o.phase("loading");
  let shown = await lookCalm(page, filled(o), o.loadMs, o);
  for (let k = 2; shown !== null && k <= Math.min(n, shown.page.of); k += 1) {
    await page.nextPage();
    shown = await lookCalm(page, (r) => r.page.n === k && r.cards.length > 0, o.loadMs, o);
  }
  if (shown === null) throw new StopRun("page", page.why?.() ?? "Shutterstock’s tab “Not submitted” did not finish loading");
  if (shown.lang !== null && shown.lang !== "en") throw new StopRun("language", "the Shutterstock page is not in English — choose English at the bottom of that page, then start again");
  o.tally.done("opened");
  o.tally.inNew(shown.images);
  o.waiting = shown.images;
  return shown;
}

/** Ticks exactly these files; `page.all` = a page on which all of them can be chosen in one go. */
export async function tickExactly(page, ids, o) {
  const right = (r) => r.cards.length > 0 && r.cards.every((c) => c.picked === ids.includes(c.id));
  const some = (r) => r.cards.length > 0;
  let shown = await look(page, some, o.fieldMs, o);
  if (page.all !== undefined && shown !== null && ids.length > 2 && shown.cards.length === ids.length && !right(shown) && await page.all()) {
    shown = await look(page, right, o.againMs, o) ?? await look(page, some, o.fieldMs, o);
  }
  for (const card of shown?.cards ?? []) {
    checkCancel(o);
    if (card.picked !== ids.includes(card.id) && !await tick(page, card.id, !card.picked, o)) throw new StopRun("page", "a file could not be ticked on the Shutterstock page");
  }
  if (await look(page, right, o.fieldMs, o) === null) throw new StopRun("page", "the files could not all be ticked");
}

/** Ticks (or unticks) one file and waits until the page shows it; `page.tries` = ways it knows to do it. */
export async function tick(page, id, on, o) {
  const quick = { ...o, pollMs: Math.min(o.pollMs, o.tickMs) };
  for (let i = 0; i < (page.tries ?? 1); i += 1) {
    await page.toggle(id);
    if (await look(page, (r) => r.cards.find((c) => c.id === id)?.picked === on, o.againMs, quick) !== null) return true;
  }
  return false;
}
