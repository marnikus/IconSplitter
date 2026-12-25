// perf/pagemeter.ts — the page's report to the helper, and the load it gets back (2026-12-25,
// docs/current/sor/performance.md). User: "make sure no performance issue after adding this feature": one short request
// every 10 s while the page is seen (5 s while the popup is open), one a minute while it is hidden or no helper answers.
// Started by start.tsx, not by a component: no test and no part of the app waits for it.
import { askPerf, LEFT, sendBeat, type PerfAnswer, type PerfAsk, type PerfLoad } from "./client";
import { findThisTab } from "./findtab";
import { watchPage } from "./pagewatch";
import { pageWork } from "./pagework";

const SEEN_MS = 10_000, OPEN_MS = 5000, REST_MS = 60_000;
/** How long to wait before the search for this page's process is tried again. */
const FIND_WAITS = [0, 30_000, 60_000, 120_000, 300_000];

export interface PerfView {
  status: "starting" | "on" | "paused" | "off";
  /** Why nothing is measured (off). */
  reason: string;
  live: PerfLoad | null;
  totals: PerfAnswer["totals"];
  /** Seconds this page was frozen in the last minute; the mean answer to the last clicks (ms). */
  freeze: number;
  click: number | null;
}
export interface PageMeter {
  start: () => void; stop: () => void;
  /** The page closes or loads again: the helper must not wait for it. */
  leave: () => void;
  /** The popup is open: fresh numbers now, and twice as often. */
  watch: (open: boolean) => void;
  /** Report now: the page was shown or hidden, or the user switched the pause. */
  turned: () => void;
  view: () => PerfView; subscribe: (listener: () => void) => () => void;
}
interface Parts { page: string; visible: () => boolean; ask: PerfAsk; find: (page: string, ask: PerfAsk) => Promise<boolean> }

const FIRST: PerfView = { status: "starting", reason: "", live: null, totals: { gmem: null, ram: null }, freeze: 0, click: null };

/** Until the next report of a page that is seen. */
function pauseOf({ status, live }: PerfView, open: boolean): number {
  if (status === "off") return open ? SEEN_MS : REST_MS;
  return open || (status === "on" && live === null) ? OPEN_MS : SEEN_MS;
}

export function createPageMeter({ page, visible, ask, find }: Parts): PageMeter {
  let view = FIRST, timer: ReturnType<typeof setTimeout> | undefined, runs = false, open = false, triedAt = 0, tries = 0, turn = 0;
  const listeners = new Set<() => void>();
  const plan = (ms: number) => { clearTimeout(timer); if (runs) timer = setTimeout(() => { void beat(); }, ms); };
  function search(known: boolean): void {
    if (known) { tries = 0; return; }
    if (!pageWork.calm() || Date.now() - triedAt < FIND_WAITS[Math.min(tries, FIND_WAITS.length - 1)]) return; // its own work would hide the pattern
    triedAt = Date.now(); tries += 1;
    void find(page, ask).catch(() => false);
  }
  async function beat(): Promise<void> {
    const mine = ++turn, report = pageWork.take(), got = await sendBeat(page, visible(), report, ask);
    if (!got.ok) pageWork.keepJobs(report);
    if (mine !== turn || !runs) return; // a newer report is on its way: its answer is the one to show
    view = got.ok ? { ...got.value, status: got.value.paused ? "paused" : "on", reason: "", ...pageWork.recent() } : { ...FIRST, status: "off", reason: got.reason };
    for (const listener of listeners) listener();
    if (got.ok && !got.value.paused) search(got.value.known);
    plan(visible() ? pauseOf(view, open) : REST_MS);
  }
  const now = () => { clearTimeout(timer); if (runs) void beat(); }, stop = () => { runs = false; clearTimeout(timer); };
  return {
    start() { if (!runs) { runs = true; plan(SEEN_MS); } },
    stop,
    leave() { if (runs) { stop(); void ask(LEFT, { page }); } },
    watch(on) { open = on; if (on) now(); },
    turned: now,
    view: () => view,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

const pageId = (): string => `page-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** This page's own meter. Nothing runs until `startPageMeter`. */
export const appMeter = createPageMeter({ page: pageId(), visible: () => document.visibilityState === "visible", ask: askPerf, find: findThisTab });

export function startPageMeter(): void {
  watchPage({ turned: appMeter.turned, left: appMeter.leave, back: appMeter.start });
  appMeter.start();
}
