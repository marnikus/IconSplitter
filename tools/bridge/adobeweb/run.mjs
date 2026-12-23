// run.mjs — the ONE Adobe run the helper drives at a time, on its own page. The
// start answers at once; the app asks for the progress, so a closed tab or a
// reload never kills a run half-way and can look at it again. Knows nothing
// about browsers or HTTP: `deps.open` supplies the page.

/* global AbortController */
import { randomUUID } from "node:crypto";
import { runAdobeCounts } from "./counts.mjs";
import { runAdobeDeclined } from "./declined.mjs";
import { runAdobeSubmit } from "./flow.mjs";
import { DEFAULTS } from "./waits.mjs";

/** The jobs: how each is run, and its result when it did nothing. */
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
const jobOf = (want) => want.job ?? "submit";
const nothing = (want) => JOBS[jobOf(want)].nothing(want);
/** What only the person can do, and how long the run waits for it. */
const PERSON = { "sign-in": "loginMs", human: "humanMs" };
/** How long the helper keeps still after a run, so that the app can fetch the result before a restart. */
const HOLD_MS = 60_000;

export function createAdobeRuns(deps) {
  let opened = null;
  let active = null;
  let latest = null;
  const now = deps.now ?? Date.now;

  const front = async () => {
    if (opened === null || opened.closed?.() === true) return false;
    await opened.front?.();
    return true;
  };
  /** A step for the person begins: the window comes to them, and the app is told until when the run waits. */
  const note = (progress) => {
    const limit = PERSON[progress.phase], before = latest.progress;
    const same = before?.phase === progress.phase;
    const waitUntil = limit === undefined ? null : same ? before.waitUntil : now() + ({ ...DEFAULTS, ...deps.timing })[limit];
    latest = { ...latest, progress: { ...progress, waitUntil }, at: now() };
    if (limit !== undefined && !same) void front();
  };
  const drop = () => { opened?.close(); opened = null; };
  const pageOf = async () => {
    if (opened !== null && opened.closed?.() !== true) return { ok: true, page: opened.page };
    opened = null;
    const next = await deps.open();
    if (next.ok) opened = next;
    return next;
  };
  const drive = async (run, want) => {
    const got = await pageOf().catch((err) => ({ ok: false, code: "browser", reason: String(err?.message ?? "").slice(0, 200) }));
    if (!got.ok) return { ok: false, code: got.code, reason: got.reason, ...nothing(want) };
    const result = await JOBS[jobOf(want)].run(got.page, want, {
      ...deps.timing, signal: run.stop.signal, onProgress: note,
    });
    // The sign-in is kept after every run: the user may close the window by hand.
    if (opened?.closed?.() === true) opened = null; else await opened?.keep?.();
    return result;
  };
  return {
    front,
    busy: () => active !== null,
    /** Working, or just ended: the helper must not restart now. */
    holds: () => active !== null || (latest !== null && now() - latest.at < HOLD_MS),
    /** The latest run, or the one named; null when there is none by that name. */
    look: (runId) => (latest !== null && (runId === "" || latest.runId === runId) ? latest : null),
    cancel(runId) {
      if (active === null || active.runId !== runId) return false;
      active.stop.abort();
      return true;
    },
    close() { if (active === null) drop(); return active === null; },
    start(want) {
      if (active !== null) return { ok: false, code: "busy", reason: "an Adobe run is already working — wait for it, or cancel it", runId: active.runId };
      const run = { runId: randomUUID(), stop: new AbortController() };
      active = run;
      latest = { runId: run.runId, job: jobOf(want), state: "running", progress: null, result: null, at: now() };
      const finished = drive(run, want)
        .catch((err) => ({ ok: false, code: "page", reason: String(err?.message ?? "").slice(0, 200), ...nothing(want) }))
        .then((result) => { latest = { ...latest, state: "ended", result, at: now() }; active = null; return result; });
      return { ok: true, runId: run.runId, finished };
    },
  };
}
