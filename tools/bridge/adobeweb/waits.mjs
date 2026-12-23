// waits.mjs — how the Adobe run waits, stops and reports. A stop is an exception
// (`StopRun`) with a code the app can show, so no step has to pass one along.

/** Half an hour for what only the person can do: the sign-in and Adobe's human check. */
const PERSON_MS = 1_800_000;

export const DEFAULTS = Object.freeze({
  pollMs: 400, calmReads: 3, loginMs: PERSON_MS, humanMs: PERSON_MS, loadMs: 60_000, busyMs: 90_000,
  fieldMs: 60_000, tileMs: 15_000, saveMs: 240_000, dialogMs: 240_000, againMs: 5_000, sendMs: 240_000, lagMs: 4_000, lagTries: 4, reopenMs: 8_000,
  maxRounds: 500, reasonMs: 20_000, reasonPollMs: 150,
});

/** The run ends here: `code` for the app, `reason` for the person. */
export class StopRun extends Error {
  constructor(code, reason) {
    super(reason);
    this.code = code;
  }
}

export function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) { resolve(); return; }
    const done = () => { clearTimeout(timer); signal?.removeEventListener("abort", done); resolve(); };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });
}

/** Called before every press: a Cancel must win over the next click. */
export function checkCancel(o) {
  if (o.signal?.aborted) throw new StopRun("cancelled", "the Adobe run was cancelled");
}

/**
 * Reads until `test(value)` is true and returns that value; null after `ms`.
 * A null reading (the page is between two loads) is simply read again.
 */
export async function until(read, test, ms, o) {
  const deadline = Date.now() + ms;
  for (;;) {
    checkCancel(o);
    const value = await read();
    checkCancel(o);
    if (value !== null && value !== undefined && await test(value)) return value;
    if (Date.now() >= deadline) return null;
    await sleep(o.pollMs, o.signal);
  }
}

/** Reads until `pick(value)` stays the same `calmReads` times and passes `test`; null after `ms`. */
export async function untilCalm(read, test, ms, o) {
  let last = null;
  let same = 0;
  return until(read, (value) => {
    const now = JSON.stringify(value);
    same = test(value) ? (now === last ? same + 1 : 1) : 0;
    last = now;
    return same >= o.calmReads;
  }, ms, o);
}
