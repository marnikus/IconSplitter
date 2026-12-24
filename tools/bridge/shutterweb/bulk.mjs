// bulk.mjs — one category for all files of a page, as the user does it by hand (2026-12-23:
// "only select all them than select the category objects than press submit"). Shutterstock's
// form takes it for several files at once. Files that are complete already are not touched.

import { checkCancel, StopRun } from "../webdriver/waits.mjs";
import { choose } from "./fill.mjs";
import { look, lookCalm, openPage, tickExactly } from "./look.mjs";

const complete = (r, ids) => ids.filter((id) => r.cards.find((c) => c.id === id)?.attention === false);

/** Waits until all are saved: for the first of many files longer, then while more of them come. */
async function saved(page, ids, o) {
  for (let n = 0, ms = o.savedMs * Math.max(1, ids.length / 20);; ms = o.savedMs) {
    const now = await look(page, (r) => complete(r, ids).length > n, ms, o);
    if (now === null) return null;
    n = complete(now, ids).length;
    if (n === ids.length) return now;
  }
}

/** Sets the category for the files that need attention, saves once, and answers the page as it is then. */
export async function setForAll(page, shown, category, o) {
  const files = shown.cards.filter((c) => c.attention && !o.tally.isStuck(c.id)), ids = files.map((c) => c.id);
  if (ids.length === 0) return shown;
  o.phase("category");
  await tickExactly(page, ids, o);
  const { form } = await lookCalm(page, (r) => r.form !== null, o.fieldMs, o) ?? { form: null };
  if (form === null) throw new StopRun("page", "Shutterstock did not show the form for the selected files");
  if (form.category === "") {
    await choose(page, "category1", category, o);
    if (await look(page, (r) => (r.form?.category ?? "") !== "", o.againMs, o) === null) throw new StopRun("page", "Shutterstock did not take the category for the selected files");
  }
  checkCancel(o);
  if (await page.save() === false) throw new StopRun("page", "Shutterstock’s Save button cannot be pressed");
  // Some cards show it only after a load.
  const now = await saved(page, ids, o) ?? await openPage(page, shown.page.n, o);
  const done = complete(now, ids);
  for (const id of done) o.tally.filled(files.find((c) => c.id === id));
  // That load may have cut the saving of many files short: the rest once more, while it helps.
  return done.length > 0 && done.length < ids.length ? setForAll(page, now, category, o) : now;
}
