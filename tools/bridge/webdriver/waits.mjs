// waits.mjs — how a run on a stock's website waits, stops and reports. A stop is an
// exception (`StopRun`) with a code the app can show, so no step has to pass one along.
// Shared by the Adobe Stock (../adobeweb) and the Shutterstock run (../shutterweb).

/** Half an hour for what only the person can do: the sign-in, a human check, a question of the site. */
export const PERSON_MS = 1_800_000;

/** The run ends here: `code` for the app, `reason` for the person. */
export class StopRun extends Error {
  constructor(code, reason) {
    super(reason);
    this.code = code;
  }
}

/** Chrome gave no answer in its time, but the tab is still there (cdp.mjs). To load the page again and look once more is safe. */
export const noAnswer = (err) => !(err instanceof StopRun) && /timed out/i.test(String(err?.message));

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
  if (o.signal?.aborted) throw new StopRun("cancelled", "the run was cancelled");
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
