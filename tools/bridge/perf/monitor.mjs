// tools/bridge/perf/monitor.mjs — a reading every five seconds, a row every minute (2026-12-25,
// docs/current/sor/performance.md). User: "isolate the app's performance to know how the app overloads the system, then
// the full PC". The app = its own tab (perf/tab.mjs finds it), the helper, and what the helper starts (robot windows,
// Inkscape, the meter itself). Chrome's graphics process serves all tabs, so its work is the app's only while the app is
// in front. A time without an answer stays a gap. Cost: see the page above — it must stay too small to notice.
import { meanOf, overloadOf, readingOf } from "./reading.mjs";
import { OVER } from "./store.mjs";
import { matchTab } from "./tab.mjs";

export const TICK_MS = 5000;
const MIN = 60_000, KEEP = 12, TREE_EVERY = 4, WATCH_MS = 3200;
/** A page that said nothing for this long is closed (a hidden one speaks once a minute). */
const GONE_MS = 150_000;
/** Longer than this between two answers — the PC slept, the meter hung — is not one reading. */
const GAP_MS = 4 * TICK_MS;

const minuteOf = (t) => Math.floor(t / MIN) * MIN;
const emptyMinute = (at) => ({ at, readings: [], used: false, freezeMs: 0, clicks: 0, clickMs: 0, doing: "" });

/** The open pages of the app: which process each one is, and whether it is in front. */
function createPages(source, now) {
  const pages = new Map();
  const alive = () => { for (const [id, p] of pages) if (now() - p.at > GONE_MS) pages.delete(id); return [...pages.values()]; };
  return {
    said(id, front) { pages.set(id, { ...pages.get(id), at: now(), front }); return pages.get(id); },
    /** False while a page of the app is open whose process is not found yet. */
    known: () => alive().every((p) => p.pid !== undefined),
    tabs: () => alive().flatMap((p) => (p.pid === undefined ? [] : [p.pid])),
    /** Every process of the browser that shows the app now — its graphics process is one of them. */
    inFront: () => alive().filter((p) => p.front && p.family !== undefined).flatMap((p) => p.family),
    /** Answers when the meter is awake and starts to watch: its first start takes longer than the page's pattern waits. */
    async find(id) {
      const p = pages.get(id);
      await source.ask("tree 0");
      if (p !== undefined) p.watch = source.ask(`watch ${WATCH_MS}`);
      return { ms: WATCH_MS };
    },
    async found(id, pulse) {
      const p = pages.get(id), seen = await p?.watch;
      const pid = p === undefined ? null : matchTab(seen ?? null, pulse);
      if (pid === null) return false;
      const parent = seen.parents[seen.pids.indexOf(pid)];
      Object.assign(p, { pid, family: seen.pids.filter((_, i) => seen.parents[i] === parent) });
      return true;
    },
  };
}

/** The minute being measured: written the moment it is over, and only if something was read in it. */
function createMinute(store) {
  let open = null;
  const close = () => { if (open !== null && open.readings.length > 0) { const { readings, ...rest } = open; store.addMinute({ ...rest, ...meanOf(readings) }); } open = null; };
  return {
    of(t) { const at = minuteOf(t); if (open !== null && open.at !== at) close(); open ??= emptyMinute(at); return open; },
    endedBy: (t) => { if (open === null || minuteOf(t) <= open.at) return false; close(); return true; },
  };
}

function takeReport(minute, store, b) {
  minute.used ||= b.used;
  minute.freezeMs += b.freezeMs; minute.clicks += b.clicks; minute.clickMs += b.clickMs;
  if (b.doing !== "") minute.doing = b.doing;
  for (const j of b.jobs) store.addJob(j);
}

const liveOf = (r, recent) => (r === undefined ? null : {
  cpu: r.cpu, gpu: r.gpu, gmem: r.gmem, ram: r.ram, disk: r.disk, diskBytes: r.diskBytes, temp: r.temp, watts: r.watts,
  app: { cpu: r.appCpu, gpu: r.appGpu, gmem: r.appGmem, ram: r.appRam }, overload: overloadOf(recent, KEEP, OVER),
});

/** `source.ask(line)`: the meter (source.mjs), null when it does not answer. `version()`: the commit the app runs from. */
export function createPerfMonitor({ source, store, now = Date.now, pid = process.pid, version = () => null, titleOf = async (v) => v }) {
  const pages = createPages(source, now), minute = createMinute(store);
  let paused = store.paused(), before = null, tree = [pid], ticks = 0, busy = false, noted = null, recent = [], totals = {};
  const forget = () => { before = null; recent = []; };
  async function noteVersion() {
    const v = version();
    if (v === null || v === noted) return;
    noted = v;
    store.addUpdate({ at: now(), version: v, title: await titleOf(v).catch(() => v) });
  }
  /** Programs the helper started; one that is older than the helper only has a used-again number. */
  const own = (answer) => { const start = answer.processes.find((p) => p[0] === pid)?.[3] ?? 0; const tabs = new Set(pages.tabs()); return { ...answer, processes: answer.processes.filter((p) => tabs.has(p[0]) || p[3] >= start - 1000) }; };
  async function read() {
    if (ticks++ % TREE_EVERY === 0) tree = (await source.ask(`tree ${pid}`))?.pids ?? tree;
    const got = await source.ask(`now ${[...new Set([...tree, ...pages.tabs()])].join(",")}`), t = now();
    if (got === null || !Array.isArray(got.cpu)) return forget();
    const answer = own(got), last = before;
    before = { t, answer };
    totals = { gmem: got.gpu ? Math.round(got.gpu.totalMb / 1024) : null, ram: Math.round(got.ramMb[1] / 1024) };
    if (last === null || t - last.t > GAP_MS) { recent = []; return; }
    const reading = readingOf(last.answer, answer, pages.known() ? new Set([...tree, ...pages.inFront()]) : null);
    if (reading === null) return;
    minute.of((last.t + t) / 2).readings.push(reading);
    recent = [...recent, reading].slice(-KEEP);
  }
  return {
    async tick() {
      if (paused || busy) return;
      busy = true;
      try { await read(); if (minute.endedBy(now())) await noteVersion(); } finally { busy = false; }
    },
    beat(b) {
      const page = pages.said(b.page, b.front);
      if (!paused) takeReport(minute.of(now()), store, b);
      return { paused, known: page.pid !== undefined, live: paused ? null : liveOf(recent[recent.length - 1], recent), totals };
    },
    find: pages.find,
    found: pages.found,
    pause(on) { paused = on; store.setPaused(on); forget(); },
  };
}
