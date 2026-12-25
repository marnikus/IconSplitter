// perf/findtab.ts — helps the helper to see which browser process is this tab (2026-12-25,
// docs/current/sor/performance.md). Windows does not say it. A background thread works for a second in a known on/off
// pattern while the helper watches (tools/bridge/perf/tab.mjs). The page itself does nothing and stays free.
import { isRecord } from "../lib/isrecord";
import type { PerfAsk } from "./client";

export const TAB_PATTERN = [1, 0, 1, 1, 0, 0, 1];
const BEAT_MS = 300;
/** The helper's watch must run before the pattern begins. The thread waits, not the page: a hidden page's clock is slow. */
const LEAD_MS = 400;

/** Works in the "on" beats, rests in the "off" ones; when each one really began and ended. Runs in the worker: it may use nothing from outside. */
export async function workPattern(pattern: readonly number[], beatMs: number, leadMs = 0): Promise<number[][]> {
  const pulse: number[][] = [], rest = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
  await rest(leadMs);
  for (const on of pattern) {
    const from = Date.now();
    if (on === 1) while (Date.now() - from < beatMs) Math.sqrt(from);
    else await rest(beatMs);
    pulse.push([on, from, Date.now()]);
  }
  return pulse;
}

function inWorker(): Promise<number[][] | null> {
  const url = URL.createObjectURL(new Blob([`(${workPattern.toString()})(${JSON.stringify(TAB_PATTERN)},${BEAT_MS},${LEAD_MS}).then(postMessage)`], { type: "text/javascript" }));
  return new Promise<number[][] | null>((resolve) => {
    const worker = new Worker(url), end = (pulse: number[][] | null) => { worker.terminate(); resolve(pulse); };
    worker.onmessage = (e: MessageEvent<number[][]>) => end(e.data);
    worker.onerror = () => end(null);
  }).finally(() => URL.revokeObjectURL(url));
}

/** True once the helper knows this page's process. */
export async function findThisTab(page: string, ask: PerfAsk): Promise<boolean> {
  if (!(await ask("/perf/find", { page })).ok) return false;
  const pulse = await inWorker();
  if (pulse === null) return false;
  const got = await ask("/perf/found", { page, pulse });
  return got.ok && isRecord(got.value) && got.value.found === true;
}
