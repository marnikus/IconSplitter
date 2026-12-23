// session.mjs — what both Adobe jobs (flow.mjs, declined.mjs) share: waiting for
// the person's sign-in, and telling a stop in words. `page` is the job's own tab.

import { StopRun, until } from "./waits.mjs";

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
