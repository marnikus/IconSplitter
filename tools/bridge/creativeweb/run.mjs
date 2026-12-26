// run.mjs — the one job of the Creative Market run: making products. One at a time
// (../webdriver/runs.mjs). The files it was given are deleted when it is over, however it ended.

import { createRuns } from "../webdriver/runs.mjs";
import { DEFAULTS, runCreative } from "./flow.mjs";

const nothing = (want) => ({ submitted: 0, submits: 0, tried: null, unsure: 0, stuck: [], steps: [], inNew: null, asked: [], products: [], publish: want.publish === true });

/** `deps.done()` = the run is over, also when no browser opened. */
export function createCreativeRuns({ done = () => undefined, ...deps }) {
  const run = (page, want, options) => runCreative(page, want, options).finally(done);
  const open = async () => {
    let opened = false;
    try {
      const got = await deps.open();
      opened = got.ok;
      return got;
    } finally { if (!opened) done(); }
  };
  return createRuns({ ...deps, open }, {
    jobs: { creative: { run, nothing } }, first: "creative", waits: DEFAULTS, busy: "a Creative Market run is already working — wait for it, or cancel it",
  });
}
