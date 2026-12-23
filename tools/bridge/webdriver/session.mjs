// session.mjs — what the runs on a stock's website share: waiting for the person's
// sign-in in the window, and telling a stop in words. `page` is the run's own tab;
// `site` = { name, elsewhere(reading), arriving?(reading) }: signed in but on another page of
// the stock, and a page that may only be slow to show itself (`o.arriveMs`).

import { StopRun, until } from "./waits.mjs";

/** Waits for a signed-in page; the user signs in themselves, in the window. `o.phase` shows it. */
export async function waitSignedIn(page, o, site) {
  let away = 0;
  let pressed = false;
  let opened = Date.now();
  const slow = Date.now() + (o.arriveMs ?? 0);
  const inside = await until(page.read, async (r) => {
    if (r.signedIn) return true;
    away += 1;
    if (/^https?:/.test(r.origin)) o.site = new URL(r.origin).host;
    if (away >= 3 && !(site.arriving?.(r) && Date.now() < slow)) o.phase("sign-in");
    if (r.signIn && !pressed) { pressed = true; await page.pressSignIn(); return false; }
    // Signed in, but the site landed on another of its pages: go to the tab.
    if (site.elsewhere(r) && Date.now() - opened > o.reopenMs) { opened = Date.now(); await page.open(1); }
    return false;
  }, o.loginMs, o);
  if (inside === null) throw new StopRun("auth", `nobody signed in to ${site.name} in the browser window — sign in there once, then start again`);
}

/** A window closed during the sign-in: the page it showed tells the person (and us) how far it was. */
function closedReason(steps, shown) {
  if (steps.includes("signed-in")) return "the browser window was closed";
  return `the browser window was closed before you were signed in${shown === undefined ? "" : ` — it last showed ${shown}`}`;
}

/** `short` names the site in “the … page could not be driven”; `shown` is the site last seen before the sign-in. */
export function failureOf(err, steps, shown, short) {
  if (err instanceof StopRun) return { code: err.code, reason: err.message };
  const text = String(err?.message ?? "");
  if (/closed/i.test(text)) return { code: "browser", reason: closedReason(steps, shown) };
  return { code: "page", reason: `the ${short} page could not be driven: ${text.slice(0, 200)}` };
}
