// perf/pagework.ts — what happened in the page since the last report (2026-12-25, docs/current/sor/performance.md):
// freezes, answers to clicks, finished jobs, and which job runs. Only sums; no timers, no React. `take()` hands them
// over and starts again, so every freeze and every job is told once.

/** What one report holds (tools/bridge/perf/routes.mjs `isBeat`). */
export interface PageReport {
  used: boolean; freezeMs: number; clicks: number; clickMs: number; doing: string;
  jobs: Array<{ name: string; items: number; ms: number; at: number }>;
}

/** The jobs whose time for 100 icons is kept. */
export type TimedJob = "Open a folder" | "Register icons" | "Approve icons";

/** Fewer icons than this say nothing about the time for 100: the work around them is most of it. */
const JOB_FROM = 10;
/** Somebody works in the app: a click or a key in the last two minutes. */
const WORKING_MS = 120_000;
const CALM_MS = 6000, RECENT_MS = 60_000, RECENT_CLICKS = 20, KEPT_JOBS = 50;

/** The names of the progress bars, as people know the work. */
const NAMES: Record<string, string> = {
  svg: "Generate SVG", "svg-image": "Create images", "svg-download": "Download SVGs", "register-svg": "Register icons", "register-images": "Register icons",
  "register-styles": "Register icons", "stock-upload": "Upload", "stock-adobe": "Submit to a stock", "stock-removal": "Remove uploads", "builder-export": "Export sheets",
  "activity-svg": "Generate SVG", "activity-builder": "SVG builder", "activity-stock": "Upload", "activity-upload": "SVG to upload", "activity-batch": "Batch folders",
  "activity-sheets": "Single sheets", "activity-selection": "Selection V2", "activity-previews": "Previews", "activity-history": "Undo / redo",
};

let freezeMs = 0, clicks = 0, clickMs = 0, touchedAt = -Infinity, jobs: PageReport["jobs"] = [];
let freezes: Array<[at: number, ms: number]> = [], lastClicks: number[] = [];
const running = new Map<symbol, string>();

export const pageWork = {
  freeze(ms: number): void { freezeMs += ms; freezes = [...freezes.filter(([at]) => Date.now() - at < RECENT_MS), [Date.now(), ms]]; },
  click(ms: number): void { clicks += 1; clickMs += ms; lastClicks = [...lastClicks, ms].slice(-RECENT_CLICKS); },
  touched(): void { touchedAt = Date.now(); },
  take(): PageReport {
    const report = { used: running.size > 0 || Date.now() - touchedAt < WORKING_MS, freezeMs, clicks, clickMs, doing: [...running.values()].pop() ?? "", jobs };
    freezeMs = 0; clicks = 0; clickMs = 0; jobs = [];
    return report;
  },
  /** The report did not arrive: a finished job is told with the next one; the rest belongs to a minute that is over. */
  keepJobs(report: PageReport): void { jobs = [...report.jobs, ...jobs].slice(-KEPT_JOBS); },
  /** Seconds frozen in the last minute, and the mean answer to the last clicks (ms). */
  recent: (): { freeze: number; click: number | null } => ({
    freeze: freezes.reduce((n, [at, ms]) => n + (Date.now() - at < RECENT_MS ? ms : 0), 0) / 1000,
    click: lastClicks.length === 0 ? null : lastClicks.reduce((a, b) => a + b, 0) / lastClicks.length,
  }),
  /** No job runs and nothing froze in the last moments: the page rests. */
  calm: (): boolean => running.size === 0 && !freezes.some(([at]) => Date.now() - at < CALM_MS),
  /** Tests only. */
  clear(): void { touchedAt = -Infinity; running.clear(); freezes = []; lastClicks = []; },
};

/** A progress bar runs from now until the returned function is called. */
export function workRuns(bar: string): () => void {
  const key = Symbol(bar);
  running.set(key, NAMES[bar] ?? "A job of the app");
  return () => { running.delete(key); };
}

export function jobDone(name: TimedJob, items: number, ms: number): void {
  if (items >= JOB_FROM && ms > 0) jobs = [...jobs, { name, items, ms: Math.round(ms), at: Date.now() }].slice(-KEPT_JOBS);
}
