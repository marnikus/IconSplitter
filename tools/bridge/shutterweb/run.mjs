// run.mjs — the job of the Shutterstock run, one at a time (../webdriver/runs.mjs).

import { createRuns } from "../webdriver/runs.mjs";
import { runShutterSubmit } from "./flow.mjs";
import { DEFAULTS } from "./look.mjs";

/** A look takes about a second: every wait is given the time for a few of them. */
const SIGHT = Object.freeze({ calmReads: 2, againMs: 12_000, wordMs: 6_000, savedMs: 20_000 });

/** `want.vision`: the same run, reading the page from its picture. */
async function run(page, want, options) {
  if (want.vision !== true) return runShutterSubmit(page, want, options);
  const seen = page.bySight(want.files.map((f) => f.name));
  try {
    return await runShutterSubmit(seen, want, { ...SIGHT, ...options });
  } finally {
    await seen.rest();
  }
}

const JOBS = {
  shutterstock: {
    run,
    nothing: (want) => ({ submitted: 0, filled: 0, submits: 0, tried: null, unsure: 0, stuck: [], steps: [], inNew: null, asked: [], trial: want.stopBeforeSubmit === true }),
  },
};

const SITE = { jobs: JOBS, first: "shutterstock", waits: DEFAULTS, busy: "a Shutterstock run is already working — wait for it, or cancel it" };

export const createShutterRuns = (deps) => createRuns(deps, SITE);
