// run.mjs — the ONE Adobe run the helper drives at a time, on its own page. The
// start answers at once; the app asks for the progress, so a closed tab or a
// reload never kills a run half-way and can look at it again. Knows nothing
// about browsers or HTTP: `deps.open` supplies the page.

/* global AbortController */
import { randomUUID } from "node:crypto";
import { runAdobeSubmit } from "./flow.mjs";

const NOTHING = { submitted: 0, shortened: 0, submits: 0, tried: null, unsure: 0, stuck: [] };

export function createAdobeRuns(deps) {
  let opened = null;
  let active = null;
  let latest = null;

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
    if (!got.ok) return { ok: false, code: got.code, reason: got.reason, ...NOTHING };
    const result = await runAdobeSubmit(got.page, want, {
      ...deps.timing, signal: run.stop.signal, onProgress: (progress) => { latest = { ...latest, progress, at: Date.now() }; },
    });
    // The sign-in is kept after every run: the user may close the window by hand.
    if (opened?.closed?.() === true) opened = null; else await opened?.keep?.();
    return result;
  };
  return {
    busy: () => active !== null,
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
      latest = { runId: run.runId, state: "running", progress: null, result: null, at: Date.now() };
      const finished = drive(run, want)
        .catch((err) => ({ ok: false, code: "page", reason: String(err?.message ?? "").slice(0, 200), ...NOTHING }))
        .then((result) => { latest = { ...latest, state: "ended", result, at: Date.now() }; active = null; return result; });
      return { ok: true, runId: run.runId, finished };
    },
  };
}
