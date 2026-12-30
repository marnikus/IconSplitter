// runs.mjs — the ONE run a stock's website has at a time, on its own page. The start
// answers at once; the app asks for the progress, so a closed tab or a reload never
// kills a run half-way and can look at it again. Knows nothing about browsers or HTTP:
// `deps.open` supplies the page, `site` the jobs:
//   site = { jobs: { <job>: { run(page, want, options), nothing(want) } }, first, waits, busy }
//   first = the job of a request that names none · waits = the default deadlines
// An opened page may say `fits(want)`: false = this run needs another one (Creative Market: the plugin or the robot's window).

/* global AbortController */
import { randomUUID } from "node:crypto";

/** What only the person can do, and how long the run waits for it. */
const PERSON = { "sign-in": "loginMs", human: "humanMs" };
/** How long the helper keeps still after a run, so that the app can fetch the result before a restart. */
const HOLD_MS = 60_000;

export function createRuns(deps, site) {
  let opened = null;
  let active = null;
  let latest = null;
  const now = deps.now ?? Date.now;
  const jobOf = (want) => want.job ?? site.first;
  const nothing = (want) => site.jobs[jobOf(want)].nothing(want);

  const front = async () => {
    if (opened === null || opened.closed?.() === true) return false;
    await opened.front?.();
    return true;
  };
  /** A step for the person begins: the window comes to them, and the app is told until when the run waits. */
  const note = (progress) => {
    const limit = PERSON[progress.phase], before = latest.progress;
    const same = before?.phase === progress.phase;
    const waitUntil = limit === undefined ? null : same ? before.waitUntil : now() + ({ ...site.waits, ...deps.timing })[limit];
    latest = { ...latest, progress: { ...progress, waitUntil }, at: now() };
    if (limit !== undefined && !same) void front();
  };
  const drop = () => { opened?.close(); opened = null; };
  const pageOf = async (want) => {
    if (opened?.fits?.(want) === false) drop();
    if (opened !== null && opened.closed?.() !== true) return { ok: true, page: opened.page };
    opened = null;
    const next = await deps.open(want);
    if (next.ok) opened = next;
    return next;
  };
  const drive = async (run, want) => {
    const got = await pageOf(want).catch((err) => ({ ok: false, code: "browser", reason: String(err?.message ?? "").slice(0, 200) }));
    if (!got.ok) return { ok: false, code: got.code, reason: got.reason, ...nothing(want) };
    const result = await site.jobs[jobOf(want)].run(got.page, want, {
      ...deps.timing, signal: run.stop.signal, onProgress: note,
    });
    // The sign-in is kept after every run: the user may close the window by hand.
    if (opened?.closed?.() === true) opened = null; else await opened?.keep?.();
    return result;
  };
  const start = (want) => {
    if (active !== null) return { ok: false, code: "busy", reason: site.busy, runId: active.runId };
    const run = { runId: randomUUID(), stop: new AbortController() };
    active = run;
    latest = { runId: run.runId, job: jobOf(want), state: "running", progress: null, result: null, at: now() };
    const finished = drive(run, want)
      .catch((err) => ({ ok: false, code: "page", reason: String(err?.message ?? "").slice(0, 200), ...nothing(want) }))
      .then((result) => { latest = { ...latest, state: "ended", result, at: now() }; active = null; return result; });
    return { ok: true, runId: run.runId, finished };
  };
  return {
    front, start,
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
  };
}
