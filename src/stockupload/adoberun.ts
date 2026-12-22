// adoberun.ts — the Adobe Stock run as the app sees it (2026-12-22): it is started
// in the local helper, which goes on by itself; this side only asks how far it is.
// So a page reload never stops a run: its name is kept, and the bar finds it again.

import { cancelAdobeRun, lookAtAdobeRun, startAdobeRun, type AdobeEnd, type AdobeLive, type AdobeWant } from "../lib/stockupload/adobewebclient";
import { createProcessSlot, publishProcess } from "../lib/processslot";
import { log } from "../log/logstore";
import { readKey, removeKey, writeKey } from "../state/safestorage";

import { endDetail } from "./adobewords";
import { adobeFinishedSpec, adobeStartedSpec } from "./stockuploadlog";

export const ADOBE_RUN_KEY = "iconSplitter.stockUpload.adobeRun.v1";
const LOOK_MS = 1000;
/** Looks in a row the helper may miss (it restarts, the computer slept) before the bar gives up. */
const MISSES = 20;

export interface AdobeProcess {
  runId: string;
  live: AdobeLive | null;
  end: AdobeEnd | null;
  /** Cancel was pressed; the helper stops before its next click. */
  cancelling: boolean;
}

export const adobeSlot = createProcessSlot<AdobeProcess>();
let timer: ReturnType<typeof setTimeout> | null = null;

const publish = (patch: Partial<AdobeProcess>): void => {
  if (adobeSlot.value !== null) publishProcess(adobeSlot, { ...adobeSlot.value, ...patch });
};

/** The run is over: shown on the bar, and one line in the log. */
function finish(end: AdobeEnd, live?: AdobeLive | null): void {
  publish({ end, ...(live ? { live } : {}) });
  log(adobeFinishedSpec({ ok: end.ok, submitted: end.submitted, left: end.stuck.length, detail: endDetail(end) }));
}

/** The end of a run nobody can tell the result of any more. */
function lostEnd(reason: string): AdobeEnd {
  const live = adobeSlot.value?.live ?? null;
  return { ok: false, code: "lost", reason, submitted: live?.submitted ?? 0, shortened: live?.shortened ?? 0, submits: 0, tried: null, unsure: 0, stuck: [] };
}

async function lookOnce(bridgeUrl: string, runId: string, missed: number): Promise<number | null> {
  const got = await lookAtAdobeRun(bridgeUrl, runId);
  if (adobeSlot.value?.runId !== runId) return null; // dismissed, or another run is shown now
  if (!got.ok) {
    if (missed + 1 < MISSES) return missed + 1;
    finish(lostEnd(`${got.reason}. Look at the Adobe window to see how far it got`));
    return null;
  }
  if (got.run === null) {
    finish(lostEnd("the helper was restarted and no longer knows this run. Look at Adobe Stock to see how far it got"));
    return null;
  }
  if (got.run.ended) {
    finish(got.run.end ?? lostEnd("the helper gave no result"), got.run.live);
    return null;
  }
  publish({ live: got.run.live ?? adobeSlot.value.live });
  return 0;
}

function follow(bridgeUrl: string, runId: string): void {
  if (timer !== null) clearTimeout(timer);
  publishProcess(adobeSlot, { runId, live: null, end: null, cancelling: false });
  writeKey(ADOBE_RUN_KEY, runId);
  const step = (missed: number) => {
    timer = setTimeout(() => { void lookOnce(bridgeUrl, runId, missed).then((next) => { if (next !== null) step(next); }); }, LOOK_MS);
  };
  step(0);
}

/** One press on Start; null when a run is shown now, else why there is none. */
export async function beginAdobeRun(bridgeUrl: string, want: AdobeWant): Promise<string | null> {
  if (adobeRunning()) return "an Adobe run is already working";
  const got = await startAdobeRun(bridgeUrl, want);
  if (!got.ok && got.runId === null) return got.reason;
  if (got.ok) log(adobeStartedSpec({ trial: want.stopBeforeSubmit }));
  follow(bridgeUrl, got.runId!);
  return null;
}

/** After a page reload: the run of before, if there is one. */
export function resumeAdobeRun(bridgeUrl: string): void {
  const runId = readKey(ADOBE_RUN_KEY);
  if (runId !== null && runId !== "" && adobeSlot.value === null) follow(bridgeUrl, runId);
}

export function stopAdobeRun(bridgeUrl: string): void {
  const run = adobeSlot.value;
  if (run === null || run.end !== null) return;
  publish({ cancelling: true });
  void cancelAdobeRun(bridgeUrl, run.runId);
}

export const adobeRunning = (): boolean => adobeSlot.value !== null && adobeSlot.value.end === null;

export function dismissAdobeRun(): void {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  removeKey(ADOBE_RUN_KEY);
  publishProcess(adobeSlot, null);
}

/** Forgets the shown run without touching the helper (a page reload, for tests). */
export function resetAdobeRun(): void {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  publishProcess(adobeSlot, null);
}
