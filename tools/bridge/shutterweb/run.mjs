// run.mjs — the job of the Shutterstock run, one at a time (../webdriver/runs.mjs).

import { createRuns } from "../webdriver/runs.mjs";
import { runShutterSubmit } from "./flow.mjs";
import { DEFAULTS } from "./look.mjs";

const JOBS = {
  shutterstock: {
    run: runShutterSubmit,
    nothing: (want) => ({ submitted: 0, filled: 0, submits: 0, tried: null, unsure: 0, stuck: [], steps: [], inNew: null, asked: [], trial: want.stopBeforeSubmit === true }),
  },
};

const SITE = { jobs: JOBS, first: "shutterstock", waits: DEFAULTS, busy: "a Shutterstock run is already working — wait for it, or cancel it" };

export const createShutterRuns = (deps) => createRuns(deps, SITE);
