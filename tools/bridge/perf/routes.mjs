// tools/bridge/perf/routes.mjs — /perf/* : what the page tells and asks (2026-12-25, docs/current/sor/performance.md).
// The same origin guard as every other route applies before this is reached (server.mjs `cors`). Measuring starts with
// the first page that reports, not with the helper: a helper nobody uses measures nothing.
//
//   POST /perf/beat    { page, front, used, freezeMs, clicks, clickMs, doing, jobs } → { ok, paused, known, live, totals }
//   POST /perf/find    { page }        → { ok, ms }      (the meter watches the browser for `ms`; the page works in its pattern)
//   POST /perf/found   { page, pulse } → { ok, found }
//   POST /perf/left    { page }        → { ok }          (closed or loaded again: not waited for)
//   POST /perf/history { hours|null, used, points, mark|null } → { ok, since, history, overloads, week, jobs, lastJobs, updates, compare, … }
//   POST /perf/pause   { paused }      → { ok, paused }
import { createPerfMonitor, TICK_MS } from "./monitor.mjs";
import { createMeterSource } from "./source.mjs";
import { openPerfStore, perfFileOf } from "./store.mjs";

const HOUR = 3600_000, WEEK = 7 * 24 * HOUR;
const MAX_BODY = 64 * 1024;

const isText = (v, max) => typeof v === "string" && v.length <= max;
const isNumber = (v, max) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;
const isPage = (v) => isText(v, 60) && v !== "";
const isJob = (j) => isText(j?.name, 60) && j.name !== "" && Number.isInteger(j.items) && j.items > 0 && isNumber(j.items, 1e6) && isNumber(j.ms, 24 * HOUR) && isNumber(j.at, 1e14);
const isBeat = (b) => isPage(b.page) && typeof b.front === "boolean" && typeof b.used === "boolean" && isNumber(b.freezeMs, HOUR) && isNumber(b.clicks, 10_000)
  && isNumber(b.clickMs, HOUR) && isText(b.doing, 80) && Array.isArray(b.jobs) && b.jobs.length <= 50 && b.jobs.every(isJob);
const isPulse = (v) => Array.isArray(v) && v.length <= 40 && v.every((p) => Array.isArray(p) && p.length === 3 && p.every((n) => isNumber(n, 1e14)));
const isQuestion = (q) => (q.hours === null || (isNumber(q.hours, 24 * 3660) && q.hours > 0)) && typeof q.used === "boolean" && Number.isInteger(q.points) && isNumber(q.points, 2000) && (q.mark === null || isNumber(q.mark, 1e14));

const wrong = () => { throw Object.assign(new Error("this is not a question the performance meter knows"), { status: 400 }); };

/** Everything the popup shows, in one answer. The comparison is with the newest update unless one is chosen. */
function historyAnswer(store, now, { hours, used, points, mark }) {
  const since = store.since(), updates = store.updates();
  const from = hours === null ? since ?? now - HOUR : now - hours * HOUR, span = { from, to: now, used };
  const chosen = mark ?? updates[0]?.at ?? null;
  return {
    since, updates, history: store.history({ ...span, points }), overloads: store.overloads(span), week: store.overloads({ from: now - WEEK, to: now, used }),
    jobs: store.jobs(span), lastJobs: store.lastJobs(), compare: chosen === null ? null : store.compare({ mark: chosen, used }),
  };
}

const ROUTES = {
  "/perf/beat": (p, b) => (isBeat(b) ? p.monitor.beat(b) : wrong()),
  "/perf/find": (p, b) => (isPage(b.page) ? p.monitor.find(b.page) : wrong()),
  "/perf/found": async (p, b) => (isPage(b.page) && isPulse(b.pulse) ? { found: await p.monitor.found(b.page, b.pulse) } : wrong()),
  "/perf/left": (p, b) => { if (!isPage(b.page)) wrong(); p.monitor.left(b.page); return {}; },
  "/perf/history": (p, b, now) => (isQuestion(b) ? { paused: p.store.paused(), ...historyAnswer(p.store, now, b) } : wrong()),
  "/perf/pause": (p, b) => { if (typeof b.paused !== "boolean") wrong(); p.monitor.pause(b.paused); return { paused: b.paused }; },
};

async function bodyOf(req, readBody) {
  try {
    const b = JSON.parse((await readBody(req, MAX_BODY)).toString());
    return b !== null && typeof b === "object" ? b : wrong();
  } catch (error) {
    if (error.status !== undefined) throw error;
    return wrong();
  }
}

/** `folder`: where the numbers are kept (`performance/` in it). `on: false` (`--no-perf`): nothing is measured or opened. */
export function createPerf({ folder, on = true, source, now = Date.now, pid, version, titleOf }) {
  let parts = null, starting = null, failed = on ? null : "this helper does not measure the performance (it was started with --no-perf)";
  async function open() {
    try {
      const store = await openPerfStore(perfFileOf(folder)), meter = source ?? createMeterSource();
      const monitor = createPerfMonitor({ source: meter, store, now, pid, version, titleOf });
      const timer = setInterval(() => { void monitor.tick().catch(() => undefined); }, TICK_MS);
      timer.unref();
      void monitor.tick().catch(() => undefined); // the first reading is only the start of the next one
      parts = { store, meter, monitor, timer };
    } catch (error) {
      failed = `the performance numbers cannot be kept: ${error.message}`;
    }
  }
  const start = () => { if (failed === null) starting ??= open(); return starting ?? Promise.resolve(); };
  return {
    start,
    store: () => parts?.store ?? null,
    stop() { if (parts === null) return; clearInterval(parts.timer); parts.meter.stop(); parts.store.close(); parts = null; },
    async handle(req, res, url, { readBody, json }) {
      const route = ROUTES[url];
      if (route === undefined || req.method !== "POST") return json(res, 404, { ok: false, reason: "unknown performance address" });
      try {
        const body = await bodyOf(req, readBody);
        await start();
        if (parts === null) return json(res, 503, { ok: false, reason: failed ?? "the performance meter has stopped" });
        return json(res, 200, { ok: true, ...(await route(parts, body, now())) });
      } catch (error) {
        return json(res, error.status ?? 500, { ok: false, reason: error.message });
      }
    },
  };
}
