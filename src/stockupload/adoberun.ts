// adoberun.ts — a run on a stock's website as the app sees it (2026-12-22: Adobe Stock;
// since 2026-12-23 also the check of tab "Not accepted", the looks of ⏱ Auto upload, and
// ✔ Shutterstock submit, since 2026-12-26 ✔ 123RF submit and products for Creative Market; one at a time): it is started
// in the local helper, which goes on by itself; this side only asks how far it is.
// So a page reload never stops a run: its name is kept, and the bar finds it again.

import {
  cancelAdobeRun, isCount, lookAtAdobeRun, startAdobeCounts, startAdobeRun, startCreativeRun, startDeclinedCheck, startRf123Counts, startRf123Run, startShutterCounts, startShutterRun, type AdobeEnd, type AdobeJob, type AdobeLive, type AdobeRunView, type AdobeStart, type AdobeWant,
} from "../lib/stockupload/adobewebclient";
import type { CreativeWant } from "../lib/stockupload/creativemarket";
import type { DeclinedMatch } from "../lib/stockupload/declined";
import type { Rf123Want } from "../lib/stockupload/rf123submit";
import type { ShutterWant } from "../lib/stockupload/shutterstock";
import { isRecord } from "../lib/isrecord";
import { createProcessSlot, publishProcess, subscribeProcess } from "../lib/processslot";
import { log } from "../log/logstore";
import { readKey, removeKey, writeKey } from "../state/safestorage";

import { endDetail } from "./adobewords";
import { saveCreativeMade } from "./creativemade";
import { beginCreative, settleCreative } from "./creativeopen";
import { creativeDetail } from "./creativewords";
import { applyDeclined } from "./declinedmarks";
import { declinedDetail } from "./declinedwords";
import { saveRf123Mark } from "./rf123mark";
import { siteOf, type RunSite } from "./runsites";
import { applySecondTry, type SecondTryResult } from "./secondtrymarks";
import {
  adobeFinishedSpec, adobeStartedSpec, creativeFinishedSpec, creativeStartedSpec, declinedFinishedSpec, declinedStartedSpec, rf123FinishedSpec, rf123StartedSpec, shutterFinishedSpec, shutterStartedSpec, type StockUploadLogSpec,
} from "./stockuploadlog";

export const ADOBE_RUN_KEY = "iconSplitter.stockUpload.adobeRun.v1";
const LOOK_MS = 1000;
/** Looks in a row the helper may miss (it restarts, the computer slept) before the bar gives up. */
const MISSES = 20;

export interface AdobeProcess {
  runId: string;
  job: AdobeJob;
  /** Started by ⏱ Auto upload: nobody watches, so no window opens at its end. */
  auto: boolean;
  /** A finished check: what of it the upload history knows. */
  matched: DeclinedMatch | null;
  /** A finished submit to 123RF: what it marked for a second attempt; null after a reload, the list shows it. */
  again: SecondTryResult | null;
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
interface StoredRun { runId: string; ended: boolean; auto: boolean; job: AdobeJob }

/** Kept to know which stock's run to ask for after a reload; which of its jobs it is, the helper tells. */
const KEPT: readonly AdobeJob[] = ["shutterstock", "shutter-counts", "123rf", "rf123-counts", "creative"];
const jobOf = (raw: unknown): AdobeJob => KEPT.find((job) => job === raw) ?? "submit";

function storedRun(): StoredRun | null {
  try {
    const raw: unknown = JSON.parse(readKey(ADOBE_RUN_KEY) ?? "null");
    return isRecord(raw) && typeof raw.runId === "string" && raw.runId !== "" ? { runId: raw.runId, ended: raw.ended === true, auto: raw.auto === true, job: jobOf(raw.job) } : null;
  } catch {
    return null;
  }
}

const storeRun = (run: StoredRun): void => { writeKey(ADOBE_RUN_KEY, JSON.stringify(run)); };

const publish = (patch: Partial<AdobeProcess>): void => {
  if (adobeSlot.value !== null) publishProcess(adobeSlot, { ...adobeSlot.value, ...patch });
};

const shownJob = (): AdobeJob => adobeSlot.value?.job ?? "submit";

const matchedOf = (end: AdobeEnd): DeclinedMatch | null => (end.check === undefined ? null : applyDeclined(end.check.files));

/** Each stock's own line in the log. */
const FINISHED = { submit: adobeFinishedSpec, counts: adobeFinishedSpec, shutterstock: shutterFinishedSpec, "shutter-counts": shutterFinishedSpec, "123rf": rf123FinishedSpec, "rf123-counts": rf123FinishedSpec, creative: creativeFinishedSpec };

function finishedSpec({ end, matched, again }: { end: AdobeEnd; matched: DeclinedMatch | null; again: SecondTryResult | null }): StockUploadLogSpec {
  const job = shownJob();
  if (job !== "declined") {
    return FINISHED[job]({ ok: end.ok, submitted: end.submitted, left: end.stuck.length, detail: `${job === "creative" ? creativeDetail(end) : endDetail(end, siteOf(job))}${again !== null && again.marked > 0 ? ` · ${again.marked} marked for a second attempt` : ""}` });
  }
  return declinedFinishedSpec({ ok: end.ok, checked: end.check?.checked ?? 0, found: matched?.found ?? 0, detail: declinedDetail({ end, matched }) });
}

/** The run is over: marks written, shown on the bar, and one line in the log. */
function finish(end: AdobeEnd, live?: AdobeLive | null): void {
  const matched = matchedOf(end), run = adobeSlot.value;
  if (run === null) return;
  if (end.settled) saveRf123Mark(end.settled);
  const again = run.job === "123rf" ? applySecondTry(end) : null;
  if (end.products) saveCreativeMade(end.products);
  publish({ end, matched, again, open: !run.auto, ...(live ? { live } : {}) });
  if (isCount(run.job)) { dismissAdobeRun(); return; } // a short look: its answer stands in the line of ⏱ Auto upload
  storeRun({ runId: run.runId, ended: true, auto: run.auto, job: run.job });
  log(finishedSpec({ end, matched, again }));
}

/** The end of a run nobody can tell the result of any more. */
function lostEnd(reason: string): AdobeEnd {
  const live = adobeSlot.value?.live ?? null;
  return { ok: false, code: "lost", reason, submitted: live?.submitted ?? 0, shortened: live?.shortened ?? 0, submits: 0, tried: null, unsure: 0, stuck: [], trial: false, steps: null, inNew: null };
}

/** Why nobody can tell the result: the helper is gone, or it no longer knows the run. */
function lostWords(got: { ok: false; reason: string } | { ok: true }, { short, name }: RunSite): string {
  return got.ok ? `the helper was restarted and no longer knows this run. Look at ${name} to see how far it got`
    : `${got.reason}. Look at the ${short} window to see how far it got`;
}

async function lookOnce(bridgeUrl: string, runId: string, missed: number): Promise<number | null> {
  const job = shownJob();
  const got = await lookAtAdobeRun(bridgeUrl, runId, job);
  if (adobeSlot.value?.runId !== runId) return null; // dismissed, or another run is shown now
  if (!got.ok && missed + 1 < MISSES) return missed + 1;
  if (!got.ok || got.run === null) {
    finish(lostEnd(lostWords(got, siteOf(job))));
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

function follow(bridgeUrl: string, runId: string, job: AdobeJob, auto = false): void {
  if (timer !== null) clearTimeout(timer);
  publishProcess(adobeSlot, { runId, job, auto, matched: null, again: null, live: null, end: null, cancelling: false, open: false });
  storeRun({ runId, ended: false, auto, job });
  const step = (missed: number) => {
    timer = setTimeout(() => { void lookOnce(bridgeUrl, runId, missed).then((next) => { if (next !== null) step(next); }); }, LOOK_MS);
  };
  step(0);
}

/** One press on Start; null when a run is shown now, else why there is none. */
async function begin(bridgeUrl: string, job: AdobeJob, ask: () => Promise<AdobeStart>, started: StockUploadLogSpec): Promise<string | null> {
  if (adobeRunning()) return "a run is already working — see the bar at the top";
  const got = await ask();
  if (!got.ok && got.runId === null) return got.reason;
  if (got.ok) log(started);
  follow(bridgeUrl, got.runId!, job);
  return null;
}

export const beginAdobeRun = (bridgeUrl: string, want: AdobeWant): Promise<string | null> =>
  begin(bridgeUrl, "submit", () => startAdobeRun(bridgeUrl, want), adobeStartedSpec({ trial: want.stopBeforeSubmit }));

export const beginShutterRun = (bridgeUrl: string, want: ShutterWant): Promise<string | null> =>
  begin(bridgeUrl, "shutterstock", () => startShutterRun(bridgeUrl, want), shutterStartedSpec({ trial: want.stopBeforeSubmit, vision: want.vision }));

export const beginRf123Run = (bridgeUrl: string, want: Rf123Want): Promise<string | null> =>
  begin(bridgeUrl, "123rf", () => startRf123Run(bridgeUrl, want), rf123StartedSpec({ trial: want.stopBeforeSubmit }));

export const beginDeclinedCheck = (bridgeUrl: string, count: number): Promise<string | null> =>
  begin(bridgeUrl, "declined", () => startDeclinedCheck(bridgeUrl, count), declinedStartedSpec({ count }));

const didNotRun = (reason: string): AdobeEnd =>
  ({ ok: false, code: "refused", reason, submitted: 0, shortened: 0, submits: 0, tried: null, unsure: 0, stuck: [], trial: false, steps: null, inNew: null });

/** The end of the run that is shown now. */
function shownEnd(runId: string): Promise<AdobeEnd> {
  return new Promise((resolve) => {
    let stop = () => undefined as void;
    const look = () => {
      const run = adobeSlot.value;
      if (run?.runId === runId && run.end === null) return;
      stop();
      resolve((run?.runId === runId ? run.end : null) ?? didNotRun("its bar was closed"));
    };
    stop = subscribeProcess(adobeSlot, look);
    look();
  });
}

/** One run of ⏱ Auto upload (or, not `auto`, of an upload that waits for it), to its end. It never follows a run that somebody else started. */
async function quietly(bridgeUrl: string, job: AdobeJob, ask: () => Promise<AdobeStart>, auto = true): Promise<AdobeEnd> {
  if (adobeRunning()) return didNotRun("another run is working");
  const got = await ask();
  if (!got.ok) return didNotRun(got.reason);
  follow(bridgeUrl, got.runId, job, auto);
  return shownEnd(got.runId);
}

export const countAdobeTabs = (bridgeUrl: string): Promise<AdobeEnd> => quietly(bridgeUrl, "counts", () => startAdobeCounts(bridgeUrl));

export const countShutterTabs = (bridgeUrl: string, vision: boolean): Promise<AdobeEnd> =>
  quietly(bridgeUrl, "shutter-counts", () => startShutterCounts(bridgeUrl, vision));

export const countRf123Tabs = (bridgeUrl: string): Promise<AdobeEnd> => quietly(bridgeUrl, "rf123-counts", () => startRf123Counts(bridgeUrl));

export function submitRf123Quietly(bridgeUrl: string, want: Rf123Want): Promise<AdobeEnd> {
  log(rf123StartedSpec({ trial: false }));
  return quietly(bridgeUrl, "123rf", () => startRf123Run(bridgeUrl, want));
}

export function submitAdobeQuietly(bridgeUrl: string, want: AdobeWant): Promise<AdobeEnd> {
  log(adobeStartedSpec({ trial: false }));
  return quietly(bridgeUrl, "submit", () => startAdobeRun(bridgeUrl, want));
}

export function submitShutterQuietly(bridgeUrl: string, want: ShutterWant): Promise<AdobeEnd> {
  log(shutterStartedSpec({ trial: false, vision: want.vision }));
  return quietly(bridgeUrl, "shutterstock", () => startShutterRun(bridgeUrl, want));
}

/** Noted before the shop is touched: until the run tells its end, nobody makes these products once more by itself. */
async function startCreative(bridgeUrl: string, want: CreativeWant): Promise<AdobeStart> {
  beginCreative(want.products.map((p) => p.id));
  const got = await startCreativeRun(bridgeUrl, want);
  if (!got.ok) settleCreative([]);
  return got;
}

/** The products of an upload to Creative Market (creativetransfer.ts), to the end; its window opens then, unless ⏱ Auto upload (`auto`) sent them. */
export function makeCreativeProducts(bridgeUrl: string, want: CreativeWant, auto = false): Promise<AdobeEnd> {
  log(creativeStartedSpec({ count: want.products.length, publish: want.publish }));
  return quietly(bridgeUrl, "creative", () => startCreative(bridgeUrl, want), auto);
}

/** A run that had ended before, as it is shown again. */
const endedProcess = (run: AdobeRunView, end: AdobeEnd): AdobeProcess =>
  ({ runId: run.runId, job: run.job, auto: false, matched: matchedOf(end), again: null, live: run.live, end, cancelling: false, open: false });

/** A run that had ended before the reload: its result again, or nothing once the helper forgot it. */
async function showEnded(bridgeUrl: string, { runId, job }: StoredRun): Promise<void> {
  const got = await lookAtAdobeRun(bridgeUrl, runId, job);
  if (adobeSlot.value !== null || storedRun()?.runId !== runId) return; // another run is shown by now
  const run = got.ok ? got.run : null;
  if (run === null || run.end === null || isCount(run.job)) { removeKey(ADOBE_RUN_KEY); return; }
  publishProcess(adobeSlot, endedProcess(run, run.end));
}

export const showAdobeResult = (open: boolean): void => { publish({ open }); };

/** A run of ⏱ Auto upload that was at work when the page was loaded again: its end is still to be told to it. */
export interface FoundRun { job: AdobeJob; end: Promise<AdobeEnd> }
let found: FoundRun | null = null;

/** Told once, to autodriver.ts: without it the step would be done again as soon as that run is over (live, 2026-12-30). */
export function takeFoundRun(): FoundRun | null {
  const run = found;
  found = null;
  return run;
}

/** After a page reload: the run of before, if there is one. */
export function resumeAdobeRun(bridgeUrl: string): void {
  const stored = storedRun();
  if (stored === null || adobeSlot.value !== null) return;
  if (stored.ended) void showEnded(bridgeUrl, stored);
  else {
    follow(bridgeUrl, stored.runId, stored.job, stored.auto);
    if (stored.auto) found = { job: stored.job, end: shownEnd(stored.runId) };
  }
}

export function stopAdobeRun(bridgeUrl: string): void {
  const run = adobeSlot.value;
  if (run === null || run.end !== null) return;
  publish({ cancelling: true });
  void cancelAdobeRun(bridgeUrl, run.runId, run.job);
}

export const adobeRunning = (): boolean => adobeSlot.value !== null && adobeSlot.value.end === null;

export function dismissAdobeRun(): void {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  removeKey(ADOBE_RUN_KEY);
  publishProcess(adobeSlot, null);
}

/** Forgets the shown run without touching the helper (a page reload, for tests). */
export function resetAdobeRun(): void {
  found = null;
  if (timer !== null) { clearTimeout(timer); timer = null; }
  publishProcess(adobeSlot, null);
}
