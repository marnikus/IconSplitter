// autodriver.ts — ⏱ Auto upload does its next step when its time has come: look at
// Adobe, run the factory, or submit tab New. One step at a time, never beside an
// upload or an Adobe run of the user. What follows is decided by automodel.ts.

import type { AdobeEnd } from "../lib/stockupload/adobewebclient";
import { log } from "../log/logstore";
import { playWarningSound } from "../ui/completionSound";
import { adobeRunning, countAdobeTabs, submitAdobeQuietly } from "./adoberun";
import { loadAdobeSettings } from "./adobesettings";
import { planAutoUpload } from "./autoplan";
import { afterCounts, afterSubmit, afterUpload, resumed, type AutoCounts, type AutoDoc, type AutoState, type AutoStep } from "./automodel";
import { getAuto, setAuto, setAutoState } from "./autostore";
import { autoUploadSpec } from "./stockuploadlog";
import type { StockUploadApi } from "./useStockUpload";

let working = false;

function countsOf(end: AdobeEnd): AutoCounts {
  const { inReview, inNew, blocked } = end.counts ?? { inReview: null, inNew: null, blocked: null };
  if (!end.ok || inReview === null || inNew === null) return { ok: false, code: end.code, reason: end.reason || "Adobe gave no numbers" };
  return { ok: true, inReview, inNew, blocked };
}

async function look(g: StockUploadApi, doc: AutoDoc): Promise<AutoState> {
  return afterCounts(doc, countsOf(await countAdobeTabs(g.model.prefs.bridgeUrl)), Date.now());
}

async function upload(g: StockUploadApi, doc: AutoDoc): Promise<AutoState> {
  const planned = planAutoUpload(g, doc.settings);
  if ("problem" in planned) return afterUpload(doc, { files: 0, failed: 0, cancelled: false, reason: planned.problem }, Date.now());
  setAutoState({ ...doc.state, step: "uploading" }); // stored first: a page closed now must not upload again
  return afterUpload(doc, await g.autoUpload(planned.factory, planned.plan), Date.now());
}

async function submit(g: StockUploadApi, doc: AutoDoc): Promise<AutoState> {
  const { category, ai } = loadAdobeSettings();
  const end = await submitAdobeQuietly(g.model.prefs.bridgeUrl, { category, ai: ai ? "yes" : "keep", stopBeforeSubmit: false });
  return afterSubmit(doc, { ok: end.ok, code: end.code, reason: end.reason, submitted: end.submitted, left: end.inNew ?? end.stuck.length }, Date.now());
}

/** `uploading` is never started from: it means an upload was cut off, and it is not repeated. */
const DO: Record<AutoStep, (g: StockUploadApi, doc: AutoDoc) => Promise<AutoState>> = {
  check: look, arrive: look, upload, submit, uploading: async (_g, doc) => resumed(doc, Date.now()),
};

/** The app itself failed in this step. Files may have gone up by then: those are awaited, never sent again. */
function broken(doc: AutoDoc, reason: string): AutoState {
  const now = Date.now(), { step } = doc.state;
  if (step === "check" || step === "arrive") return afterCounts(doc, { ok: false, code: "app", reason }, now);
  if (step === "submit") return afterSubmit(doc, { ok: false, code: "app", reason, submitted: 0, left: 0 }, now);
  if (getAuto().state.step === "uploading") return { ...resumed(getAuto(), now), last: { at: now, text: `The upload stopped: ${reason}`, err: true } };
  return afterUpload(doc, { files: 0, failed: 0, cancelled: false, reason }, now);
}

/** The step's outcome — unless it was turned off, or off and on, meanwhile: then only what happened is kept. */
function keep(doc: AutoDoc, next: AutoState): void {
  const now = getAuto();
  setAuto({ ...now, state: now.state.since === doc.state.since ? next : { ...now.state, last: next.last } });
  if (next.since === 0 && next.last?.err === true) playWarningSound(); // it turned itself off
  if (next.last !== null) log(autoUploadSpec({ err: next.last.err, text: next.last.text }));
}

const busy = (g: StockUploadApi): boolean => g.model.uploading || g.model.busy !== null || adobeRunning();

export async function autoTick(g: StockUploadApi): Promise<void> {
  const doc = getAuto();
  if (doc.state.since === 0 || working || busy(g) || Date.now() < doc.state.nextAt) return;
  working = true;
  try {
    keep(doc, await DO[doc.state.step](g, doc));
  } catch (error) {
    keep(doc, broken(doc, error instanceof Error ? error.message : String(error)));
  } finally {
    working = false;
  }
}

/** For tests: forgets a step in flight, as a reload does. */
export function resetAutoTick(): void { working = false; }
