// session.mjs — what the Adobe jobs (flow.mjs, declined.mjs, counts.mjs) share:
// waiting for the person's sign-in, opening a tab, and telling a stop in words. `page` is the job's own tab.

import * as shared from "../webdriver/session.mjs";
import { checkCancel, StopRun, untilCalm } from "./waits.mjs";

/** Adobe may open another of its tabs after the sign-in. */
const OPEN_TRIES = 3;
const ADOBE = { name: "Adobe Stock", elsewhere: (r) => r.onAdobe && !r.signIn && !r.path.includes("/uploads") };

export const waitSignedIn = (page, o) => shared.waitSignedIn(page, o, ADOBE);
export const failureOf = (err, steps, shown) => shared.failureOf(err, steps, shown, "Adobe");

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
