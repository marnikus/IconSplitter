// run.mjs — the job of the 123RF run: from its FTP folder through tab Draft to review. One at
// a time (../webdriver/runs.mjs).

import { createRuns } from "../webdriver/runs.mjs";
import { runRf123Submit } from "./flow.mjs";
import { DEFAULTS } from "./look.mjs";

const JOBS = {
  "123rf": {
    run: runRf123Submit,
    nothing: (want) => ({ submitted: 0, taken: 0, submits: 0, tried: null, unsure: 0, stuck: [], steps: [], inNew: null, asked: [], trial: want.stopBeforeSubmit === true }),
  },
};

const SITE = { jobs: JOBS, first: "123rf", waits: DEFAULTS, busy: "a 123RF run is already working — wait for it, or cancel it" };

export const createRf123Runs = (deps) => createRuns(deps, SITE);
