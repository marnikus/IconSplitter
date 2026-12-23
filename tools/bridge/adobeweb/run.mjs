// run.mjs — the jobs of the Adobe run: sending tab New to review, reading tab "Not
// accepted", counting two tabs. One at a time (../webdriver/runs.mjs).

import { createRuns } from "../webdriver/runs.mjs";
import { runAdobeCounts } from "./counts.mjs";
import { runAdobeDeclined } from "./declined.mjs";
import { runAdobeSubmit } from "./flow.mjs";
import { DEFAULTS } from "./waits.mjs";

/** How each job is run, and its result when it did nothing. */
const JOBS = {
  submit: {
    run: runAdobeSubmit,
    nothing: (want) => ({ submitted: 0, shortened: 0, submits: 0, tried: null, unsure: 0, stuck: [], steps: [], inNew: null, trial: want.stopBeforeSubmit === true }),
  },
  declined: {
    run: (page, want, options) => runAdobeDeclined(page.declined, want, options),
    nothing: () => ({ checked: 0, total: null, unread: 0, steps: [], files: [] }),
  },
  counts: { run: runAdobeCounts, nothing: () => ({ inReview: null, inNew: null, blocked: null, steps: [] }) },
};

const ADOBE = { jobs: JOBS, first: "submit", waits: DEFAULTS, busy: "an Adobe run is already working — wait for it, or cancel it" };

export const createAdobeRuns = (deps) => createRuns(deps, ADOBE);
