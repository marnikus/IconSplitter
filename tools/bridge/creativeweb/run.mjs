// run.mjs — the one job of the Creative Market run: making products. One at a time
// (../webdriver/runs.mjs). The files it was given are deleted when it is over, however it ended.

import { createRuns } from "../webdriver/runs.mjs";
import { StopRun } from "../webdriver/waits.mjs";
import { DEFAULTS, runCreative } from "./flow.mjs";

const nothing = (want) => ({ submitted: 0, submits: 0, tried: null, unsure: 0, stuck: [], steps: [], inNew: null, asked: [], products: [], publish: want.publish === true });

/** Where products are made: through the plugin in the user's own Chrome, or in the robot's window. */
const byPlugin = (want) => want?.by === "plugin";

/**
 * A page that can `stop()` is not waited for after Cancel: on a busy computer Chrome gives a window behind others hardly a
 * turn, and one step took half a minute (measured, 2026-12-30).
 */
function stoppable(page, signal) {
  if (page.stop === undefined || signal === undefined) return page;
  const cancelled = new Promise((_resolve, reject) => {
    const end = () => { page.stop(); reject(new StopRun("cancelled", "the run was cancelled")); };
    if (signal.aborted) end(); else signal.addEventListener("abort", end, { once: true });
  });
  cancelled.catch(() => undefined); // nobody may be waiting for a step right then
  return Object.fromEntries(Object.entries(page).map(([name, step]) => [name, (...args) => Promise.race([step(...args), cancelled])]));
}

/** `deps.open(want)` opens the page for this way; `deps.done()` = the run is over, also when no browser opened. */
export function createCreativeRuns({ done = () => undefined, ...deps }) {
  const run = (page, want, options) => runCreative(stoppable(page, options?.signal), want, options).finally(done);
  const open = async (want) => {
    let opened = false;
    try {
      const got = await deps.open(want);
      opened = got.ok;
      return got.ok ? { ...got, fits: (next) => byPlugin(next) === byPlugin(want) } : got;
    } finally { if (!opened) done(); }
  };
  return createRuns({ ...deps, open }, {
    jobs: { creative: { run, nothing } }, first: "creative", waits: DEFAULTS, busy: "a Creative Market run is already working — wait for it, or cancel it",
  });
}
