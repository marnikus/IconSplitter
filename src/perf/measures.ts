// perf/measures.ts — the rows of the performance popup, their units, and the change after an update (2026-12-25,
// docs/current/sor/performance.md). User: "isolate the app's performance … then the full PC": the app's rows first.
import type { PerfSide } from "./client";
import type { TimedJob } from "./pagework";

export type Unit = "percent" | "gb" | "seconds" | "ms";
export interface AppRow { key: "appCpu" | "appGpu" | "appGmem" | "appRam" | "freeze" | "click"; name: string; hint: string; unit: Unit }
export interface PcRow { key: "cpu" | "gpu" | "gmem" | "ram" | "disk"; app: string | null; name: string; unit: Unit }

export const APP_ROWS: readonly AppRow[] = [
  { key: "appCpu", name: "Processor (CPU)", hint: "of the whole processor", unit: "percent" },
  { key: "appGpu", name: "Graphics card (GPU)", hint: "while the app is in front", unit: "percent" },
  { key: "appGmem", name: "Graphics memory", hint: "while the app is in front", unit: "gb" },
  { key: "appRam", name: "Memory (RAM)", hint: "tab, helper and robots together", unit: "gb" },
  { key: "freeze", name: "Page freezes", hint: "per minute of work", unit: "seconds" },
  { key: "click", name: "Answer to a click", hint: "from the click to the change", unit: "ms" },
];
export const JOB_ROWS: readonly TimedJob[] = ["Open a folder", "Register icons", "Approve icons"];
export const PC_ROWS: readonly PcRow[] = [
  { key: "cpu", app: "appCpu", name: "Processor (CPU)", unit: "percent" },
  { key: "gpu", app: "appGpu", name: "Graphics card (GPU)", unit: "percent" },
  { key: "gmem", app: "appGmem", name: "Graphics memory", unit: "gb" },
  { key: "ram", app: "appRam", name: "Memory (RAM)", unit: "gb" },
  { key: "disk", app: null, name: "Disk", unit: "percent" },
];

const UNIT_TEXT: Record<Unit, string> = { percent: "%", gb: " GB", seconds: " s", ms: " ms" };
/** Below this a number is shown with one digit after the point. */
const FINE_BELOW: Record<Unit, number> = { percent: 1, gb: 10, seconds: 10, ms: 0 };
/** A smaller difference than this nobody notices, whatever its percentage. */
const NOTICED: Record<Unit, number> = { percent: 0.5, gb: 0.05, seconds: 0.1, ms: 4 };
const SAME = 0.05;

export function valueText(value: number | null | undefined, unit: Unit): string {
  if (value === null || value === undefined) return "–";
  return `${value !== 0 && value < FINE_BELOW[unit] ? value.toFixed(1) : Math.round(value)}${UNIT_TEXT[unit]}`;
}

export interface Change { way: "lower" | "higher" | "same"; percent: number }

/** How far `after` is from `before`; null when one of them was not measured. */
export function changeOf(before: number | null | undefined, after: number | null | undefined, unit: Unit): Change | null {
  if (before === null || after === null || before === undefined || after === undefined) return null;
  const share = before === 0 ? (after === 0 ? 0 : Infinity) : Math.abs(after - before) / before;
  if (share < SAME || Math.abs(after - before) < NOTICED[unit]) return { way: "same", percent: 0 };
  return { way: after < before ? "lower" : "higher", percent: Math.min(999, Math.round(share * 100)) };
}

export interface Chip { text: string; tone: "better" | "worse" | "same" | "plain" }

/** Less is better for the app; what other programs do is only lower or higher. */
export function chipOf(change: Change | null, judged: boolean): Chip | null {
  if (change === null) return null;
  if (change.way === "same") return { text: "Same", tone: "same" };
  if (!judged) return { text: `${change.percent}% ${change.way}`, tone: "plain" };
  return change.way === "lower" ? { text: `${change.percent}% better`, tone: "better" } : { text: `${change.percent}% worse`, tone: "worse" };
}

/** Every judged measure of a comparison: the app's rows and its jobs. */
export function judgedChanges(before: PerfSide | null, after: PerfSide | null, jobs: Record<string, { before: number | null; after: number | null }>): Change[] {
  const rows = APP_ROWS.map((r) => changeOf(before?.[r.key], after?.[r.key], r.unit));
  return [...rows, ...JOB_ROWS.map((name) => changeOf(jobs[name]?.before, jobs[name]?.after, "seconds"))].filter((c): c is Change => c !== null);
}
