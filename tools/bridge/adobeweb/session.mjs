// session.mjs — what the Adobe jobs (flow.mjs, declined.mjs, counts.mjs) share:
// waiting for the person's sign-in, opening a tab, and telling a stop in words. `page` is the job's own tab.

import { checkCancel, StopRun, until, untilCalm } from "./waits.mjs";

/** Adobe may open another of its tabs after the sign-in. */
const OPEN_TRIES = 3;

/** Waits for a signed-in page; the user signs in themselves, in the window. `o.phase` shows it. */
export async function waitSignedIn(page, o) {
  let away = 0;
  let pressed = false;
  let opened = Date.now();
  const inside = await until(page.read, async (r) => {
    if (r.signedIn) return true;
    away += 1;
    if (/^https?:/.test(r.origin)) o.site = new URL(r.origin).host;
    if (away >= 3) o.phase("sign-in");
    if (r.signIn && !pressed) { pressed = true; await page.pressSignIn(); return false; }
    // Signed in, but Adobe landed on another of its pages: go to the tab.
    const elsewhere = r.onAdobe && !r.signIn && !r.path.includes("/uploads");
    if (elsewhere && Date.now() - opened > o.reopenMs) { opened = Date.now(); await page.open(1); }
    return false;
  }, o.loginMs, o);
  if (inside === null) throw new StopRun("auth", "nobody signed in to Adobe Stock in the browser window — sign in there once, then start again");
}

/** Loads page `n` of a tab that is only looked at and answers its calm reading. */
export async function openTab(page, n, o, { name, phase }) {
  for (let i = 0; i < OPEN_TRIES; i += 1) {
    checkCancel(o);
    await page.open(n);
    await waitSignedIn(page, o);
    o.steps.add("signed-in");
    o.phase(phase);
    const shown = await untilCalm(page.read, (r) => r.signedIn && !r.loading, o.loadMs, o);
    if (shown?.onTab) { o.steps.add("opened"); return shown; }
  }
  throw new StopRun("page", `Adobe’s tab ${name} did not open`);
}

/** A window closed during the sign-in: the site it showed tells the person (and us) how far it was. */
function closedReason(steps, site) {
  if (steps.includes("signed-in")) return "the browser window was closed";
  return `the browser window was closed before you were signed in${site === undefined ? "" : ` — it last showed ${site}`}`;
}

export function failureOf(err, steps, site) {
  if (err instanceof StopRun) return { code: err.code, reason: err.message };
  const text = String(err?.message ?? "");
  if (/closed/i.test(text)) return { code: "browser", reason: closedReason(steps, site) };
  return { code: "page", reason: `the Adobe page could not be driven: ${text.slice(0, 200)}` };
}
