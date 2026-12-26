// looking.mjs — how a run looks at a stock's page: until something is true, and never past
// a pop-up it does not know. Such a pop-up is never answered by guess: the person answers,
// in the window, and the run goes on. Its words are kept for the result (`o.asked`).
// Shared by the Shutterstock (../shutterweb) and the 123RF run (../rf123web).

import { StopRun, until, untilCalm } from "./waits.mjs";

/** `name` = the stock, for the sentence when nobody answered. */
export function createLook(name) {
  /** The person answers a pop-up. The step before it is then given its full time again. */
  const answered = async (page, dialog, o) => {
    const before = o.tally.phaseNow();
    o.asked.push(dialog);
    o.phase("human");
    o.tally.now(dialog.text.slice(0, 160));
    if (await until(page.read, (r) => r.dialog === null, o.humanMs, o) === null) throw new StopRun("human", `${name} asked something in the browser window and nobody answered`);
    o.tally.done("human");
    o.phase(before);
  };
  const lookWith = (how) => async (page, test, ms, o) => {
    for (;;) {
      let dialog = null;
      const seen = await how(page.read, (r) => { dialog = r.dialog; return dialog !== null || test(r); }, ms, o);
      if (seen === null || dialog === null) return seen;
      await answered(page, dialog, o);
    }
  };
  return {
    /** The first reading that passes `test`; null after `ms`. */
    look: lookWith(until),
    /** The same, once the page has stopped changing. */
    lookCalm: lookWith(untilCalm),
  };
}
