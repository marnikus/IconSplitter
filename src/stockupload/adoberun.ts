// adoberun.ts — an Adobe Stock run as the app sees it (2026-12-22; since 2026-12-23
// also the check of tab "Not accepted", one of the two at a time): it is started
// in the local helper, which goes on by itself; this side only asks how far it is.
// So a page reload never stops a run: its name is kept, and the bar finds it again.

import {
  cancelAdobeRun, lookAtAdobeRun, startAdobeRun, startDeclinedCheck, type AdobeEnd, type AdobeJob, type AdobeLive, type AdobeRunView, type AdobeStart, type AdobeWant,
} from "../lib/stockupload/adobewebclient";
import type { DeclinedMatch } from "../lib/stockupload/declined";
import { isRecord } from "../lib/isrecord";
import { createProcessSlot, publishProcess } from "../lib/processslot";
import { log } from "../log/logstore";
import { readKey, removeKey, writeKey } from "../state/safestorage";

import { endDetail } from "./adobewords";
import { applyDeclined } from "./declinedmarks";
import { declinedDetail } from "./declinedwords";
import { adobeFinishedSpec, adobeStartedSpec, declinedFinishedSpec, declinedStartedSpec, type StockUploadLogSpec } from "./stockuploadlog";

export const ADOBE_RUN_KEY = "iconSplitter.stockUpload.adobeRun.v1";
const LOOK_MS = 1000;
/** Looks in a row the helper may miss (it restarts, the computer slept) before the bar gives up. */
const MISSES = 20;

export interface AdobeProcess {
  runId: string;
  job: AdobeJob;
  /** A finished check: what of it the upload history knows. */
  matched: DeclinedMatch | null;
  live: AdobeLive | null;
  end: AdobeEnd | null;
  /** Cancel was pressed; the helper stops before its next click. */
  cancelling: boolean;
  /** The result window is open: by itself when the run ends, later from the bar. */
  open: boolean;
}

export const adobeSlot = createProcessSlot<AdobeProcess>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** The run whose bar is still open. `ended` is kept, so a reload never takes a finished run for a lost one. */
interface StoredRun { runId: string; ended: boolean }

function storedRun(): StoredRun | null {
  try {
    const raw: unknown = JSON.parse(readKey(ADOBE_RUN_KEY) ?? "null");
    return isRecord(raw) && typeof raw.runId === "string" && raw.runId !== "" ? { runId: raw.runId, ended: raw.ended === true } : null;
  } catch {
    return null;
  }
}

const storeRun = (run: StoredRun): void => { writeKey(ADOBE_RUN_KEY, JSON.stringify(run)); };

const publish = (patch: Partial<AdobeProcess>): void => {
  if (adobeSlot.value !== null) publishProcess(adobeSlot, { ...adobeSlot.value, ...patch });
};

const matchedOf = (end: AdobeEnd): DeclinedMatch | null => (end.check === undefined ? null : applyDeclined(end.check.files));

function finishedSpec(end: AdobeEnd, matched: DeclinedMatch | null): StockUploadLogSpec {
  if (adobeSlot.value?.job !== "declined") return adobeFinishedSpec({ ok: end.ok, submitted: end.submitted, left: end.stuck.length, detail: endDetail(end) });
  return declinedFinishedSpec({ ok: end.ok, checked: end.check?.checked ?? 0, found: matched?.found ?? 0, detail: declinedDetail({ end, matched }) });
}

/** The run is over: marks written, shown on the bar, and one line in the log. */
function finish(end: AdobeEnd, live?: AdobeLive | null): void {
  const matched = matchedOf(end);
  publish({ end, matched, open: true, ...(live ? { live } : {}) });
  if (adobeSlot.value !== null) storeRun({ runId: adobeSlot.value.runId, ended: true });
  log(finishedSpec(end, matched));
}

/** The end of a run nobody can tell the result of any more. */
function lostEnd(reason: string): AdobeEnd {
  const live = adobeSlot.value?.live ?? null;
  return { ok: false, code: "lost", reason, submitted: live?.submitted ?? 0, shortened: live?.shortened ?? 0, submits: 0, tried: null, unsure: 0, stuck: [], trial: false, steps: null, inNew: null };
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
  publish({ job: got.run.job });
  if (got.run.ended) {
    finish(got.run.end ?? lostEnd("the helper gave no result"), got.run.live);
    return null;
  }
  publish({ live: got.run.live ?? adobeSlot.value.live });
  return 0;
}

function follow(bridgeUrl: string, runId: string, job: AdobeJob): void {
  if (timer !== null) clearTimeout(timer);
  publishProcess(adobeSlot, { runId, job, matched: null, live: null, end: null, cancelling: false, open: false });
  storeRun({ runId, ended: false });
  const step = (missed: number) => {
    timer = setTimeout(() => { void lookOnce(bridgeUrl, runId, missed).then((next) => { if (next !== null) step(next); }); }, LOOK_MS);
  };
  step(0);
}

/** One press on Start; null when a run is shown now, else why there is none. */
async function begin(bridgeUrl: string, job: AdobeJob, ask: () => Promise<AdobeStart>, started: StockUploadLogSpec): Promise<string | null> {
  if (adobeRunning()) return "an Adobe run is already working";
  const got = await ask();
  if (!got.ok && got.runId === null) return got.reason;
  if (got.ok) log(started);
  follow(bridgeUrl, got.runId!, job);
  return null;
}

export const beginAdobeRun = (bridgeUrl: string, want: AdobeWant): Promise<string | null> =>
  begin(bridgeUrl, "submit", () => startAdobeRun(bridgeUrl, want), adobeStartedSpec({ trial: want.stopBeforeSubmit }));

export const beginDeclinedCheck = (bridgeUrl: string, count: number): Promise<string | null> =>
  begin(bridgeUrl, "declined", () => startDeclinedCheck(bridgeUrl, count), declinedStartedSpec({ count }));

/** A run that had ended before, as it is shown again. */
const endedProcess = (run: AdobeRunView, end: AdobeEnd): AdobeProcess =>
  ({ runId: run.runId, job: run.job, matched: matchedOf(end), live: run.live, end, cancelling: false, open: false });

/** A run that had ended before the reload: its result again, or nothing once the helper forgot it. */
async function showEnded(bridgeUrl: string, runId: string): Promise<void> {
  const got = await lookAtAdobeRun(bridgeUrl, runId);
  if (adobeSlot.value !== null || storedRun()?.runId !== runId) return; // another run is shown by now
  const run = got.ok ? got.run : null;
  if (run === null || run.end === null) { removeKey(ADOBE_RUN_KEY); return; }
  publishProcess(adobeSlot, endedProcess(run, run.end));
}

export const showAdobeResult = (open: boolean): void => { publish({ open }); };

/** After a page reload: the run of before, if there is one. */
export function resumeAdobeRun(bridgeUrl: string): void {
  const stored = storedRun();
  if (stored === null || adobeSlot.value !== null) return;
  if (stored.ended) void showEnded(bridgeUrl, stored.runId);
  else follow(bridgeUrl, stored.runId, "submit"); // the helper tells which job it is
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
