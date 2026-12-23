// counts.mjs — the look of the auto upload (2026-12-23): how many files Adobe has
// in review, how many wait in tab New, and whether this account may submit now.
// It opens the two tabs and reads; nothing is pressed. A number that was not read
// is null, and the run is then not ok: nobody may upload on a guess.

import { PAGE_SIZE } from "./page.mjs";
import { failureOf, openTab, waitSignedIn } from "./session.mjs";
import { DEFAULTS, StopRun, untilCalm } from "./waits.mjs";

/** Adobe's own total, else the files shown — unless the page is full and there may be more. */
function sizeOf(total, shown, name) {
  const size = total ?? (shown < PAGE_SIZE ? shown : null);
  if (size === null) throw new StopRun("page", `Adobe did not tell how many files are in tab ${name}`);
  return size;
}

async function readNew(page, o) {
  await page.open(1);
  await waitSignedIn(page, o);
  o.phase("new");
  const shown = await untilCalm(page.read, (r) => r.signedIn && !r.loading, o.loadMs, o);
  if (shown === null) throw new StopRun("page", "Adobe’s New tab did not finish loading");
  return shown;
}

export async function runAdobeCounts(page, _want, options = {}) {
  const o = { ...DEFAULTS, ...options, steps: new Set(), at: "opening" };
  o.phase = (phase) => { if (o.at !== phase) { o.at = phase; options.onProgress?.({ phase }); } };
  const got = { inReview: null, inNew: null, blocked: null };
  try {
    const review = await openTab(page.review, 1, o, { name: "In review", phase: "review" });
    got.inReview = sizeOf(review.total, review.ids.length, "In review");
    const news = await readNew(page, o);
    got.inNew = sizeOf(news.total, news.tiles.length, "New");
    got.blocked = news.blocked;
    return { ok: true, ...got, steps: [...o.steps] };
  } catch (err) {
    return { ok: false, ...failureOf(err, [...o.steps], o.site), ...got, steps: [...o.steps] };
  }
}
