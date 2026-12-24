// run.mjs — the jobs of the Shutterstock run: submitting tab Not submitted, and counting it and
// tab Pending. One at a time (../webdriver/runs.mjs).

import { createRuns } from "../webdriver/runs.mjs";
import { runShutterCounts } from "./counts.mjs";
import { runShutterSubmit } from "./flow.mjs";
import { DEFAULTS } from "./look.mjs";

/** A look takes about a second: every wait is given the time for a few of them. */
const SIGHT = Object.freeze({ calmReads: 2, againMs: 12_000, barMs: 4_000, wordMs: 6_000, savedMs: 20_000 });

/** `want.vision`: the same job, reading the page from its picture. */
const eitherWay = (job) => async (page, want, options) => {
  if (want.vision !== true) return job(page, want, options);
  const seen = page.bySight((want.files ?? []).map((f) => f.name));
  try {
    return await job(seen, want, { ...SIGHT, ...options });
  } finally {
    await seen.rest();
  }
};

const JOBS = {
  shutterstock: {
    run: eitherWay(runShutterSubmit),
    nothing: (want) => ({ submitted: 0, filled: 0, submits: 0, tried: null, unsure: 0, stuck: [], steps: [], inNew: null, asked: [], trial: want.stopBeforeSubmit === true }),
  },
  "shutter-counts": { run: eitherWay(runShutterCounts), nothing: () => ({ inReview: null, inNew: null, blocked: null, steps: [] }) },
};

const SITE = { jobs: JOBS, first: "shutterstock", waits: DEFAULTS, busy: "a Shutterstock run is already working — wait for it, or cancel it" };

export const createShutterRuns = (deps) => createRuns(deps, SITE);
