// autodriver.ts — ⏱ Auto upload does the next step of a stock when its time has come:
// look at its website, run its factory, or submit what arrived. One step at a time for all
// stocks together, never beside an upload or a run of the user. What follows is decided by automodel.ts.

import type { AdobeEnd, AdobeJob } from "../lib/stockupload/adobewebclient";
import { shutterFilesOf } from "../lib/stockupload/shutterstock";
import { log } from "../log/logstore";
import { playWarningSound } from "../ui/completionSound";
import { adobeRunning, countAdobeTabs, countRf123Tabs, countShutterTabs, submitAdobeQuietly, submitRf123Quietly, submitShutterQuietly, takeFoundRun } from "./adoberun";
import { loadAdobeSettings } from "./adobesettings";
import { planAutoUpload } from "./autoplan";
import { afterCounts, afterSubmit, afterUpload, autoSiteOf, dueAt, folderAway, isOn, lookAgain, resumed, type AutoCounts, type AutoDoc, type AutoState, type AutoStep, type AutoStockId, type AutoSubmitEnd } from "./automodel";
import { autoDocs, getAuto, setAuto, setAutoState } from "./autostore";
import { rf123WantOf } from "./rf123want";
import { loadShutterSettings, shutterCombines } from "./shuttersettings";
import { autoUploadSpec } from "./stockuploadlog";
import type { StockUploadApi } from "./useStockUpload";

/** The stock whose step runs now. */
let working: AutoStockId | null = null;
export const autoWorking = (): AutoStockId | null => working;

/** The folder whose icons are listed now; "" = none, or not read yet. */
export const openFolder = ({ model }: StockUploadApi): string => (model.discovery === null ? "" : model.rootName);

/** What is asked of each stock's website. */
interface AutoSide { count: (g: StockUploadApi) => Promise<AdobeEnd>; submit: (g: StockUploadApi) => Promise<AdobeEnd> }
/** Creative Market has no review; its circle has no such step (automodel.ts). */
const noReview = (): Promise<AdobeEnd> => Promise.reject(new Error("Creative Market has no review"));
const SIDES: Record<AutoStockId, AutoSide> = {
  "adobe-stock": {
    count: (g) => countAdobeTabs(g.model.prefs.bridgeUrl),
    submit: (g) => {
      const { category, ai } = loadAdobeSettings();
      return submitAdobeQuietly(g.model.prefs.bridgeUrl, { category, ai: ai ? "yes" : "keep", stopBeforeSubmit: false });
    },
  },
  shutterstock: {
    count: (g) => countShutterTabs(g.model.prefs.bridgeUrl, loadShutterSettings().vision),
    submit: (g) => submitShutterQuietly(g.model.prefs.bridgeUrl, { ...loadShutterSettings(), files: shutterFilesOf(g.items, shutterCombines(g)), stopBeforeSubmit: false }),
  },
  "123rf": { count: (g) => countRf123Tabs(g.model.prefs.bridgeUrl), submit: (g) => submitRf123Quietly(g.model.prefs.bridgeUrl, rf123WantOf(g, false)) },
  "creative-market": { count: noReview, submit: noReview },
};

function countsOf(end: AdobeEnd, stock: AutoStockId): AutoCounts {
  const { inReview, inNew, blocked } = end.counts ?? { inReview: null, inNew: null, blocked: null };
  if (!end.ok || inReview === null || inNew === null) return { ok: false, code: end.code, reason: end.reason || `${autoSiteOf(stock).short} gave no numbers` };
  return { ok: true, inReview, inNew, blocked };
}

const looked = (doc: AutoDoc, end: AdobeEnd): AutoState => afterCounts(doc, countsOf(end, doc.stock), Date.now());
const look = async (g: StockUploadApi, doc: AutoDoc): Promise<AutoState> => looked(doc, await SIDES[doc.stock].count(g));

async function upload(g: StockUploadApi, doc: AutoDoc): Promise<AutoState> {
  const again = lookAgain(doc, Date.now());
  if (again !== null) return again;
  const planned = planAutoUpload(g, { stock: doc.stock, ...doc.settings });
  if ("problem" in planned) return afterUpload(doc, { files: 0, failed: 0, cancelled: false, reason: planned.problem }, Date.now());
  setAutoState(doc.stock, { ...doc.state, step: "uploading" }); // stored first: a page closed now must not upload again
  return afterUpload(doc, await g.autoUpload(planned.factory, planned.plan), Date.now());
}

/** Of the files that are not in the stock's tab, those it still works on are told apart: they come later. `again`: marked for a second attempt. */
export function submitEndOf({ ok, code, reason, submitted, inNew, stuck, settled, leftover = [] }: AdobeEnd): AutoSubmitEnd {
  const gone = stuck.filter((file) => file.away === true).length, again = stuck.filter((file) => file.unsuccessful !== undefined).length;
  const slow = Math.min(gone - again, Math.max(0, (settled?.left ?? 0) - (inNew ?? 0))), queued = stuck.filter((file) => file.unsuccessful === "queue").length;
  return { ok, code, reason, submitted, left: inNew ?? stuck.length - gone, away: gone - again - slow, coming: slow + queued, again, older: leftover.filter((file) => file.unsuccessful === "queue").length };
}

const submitted = (doc: AutoDoc, end: AdobeEnd): AutoState => afterSubmit(doc, submitEndOf(end), Date.now());
const submit = async (g: StockUploadApi, doc: AutoDoc): Promise<AutoState> => submitted(doc, await SIDES[doc.stock].submit(g));

/** `uploading` is never started from: it means an upload was cut off, and it is not repeated. */
const DO: Record<AutoStep, (g: StockUploadApi, doc: AutoDoc) => Promise<AutoState>> = {
  check: look, arrive: look, upload, submit, uploading: async (_g, doc) => resumed(doc, Date.now()),
};

/** The app itself failed in this step. Files may have gone up by then: those are awaited, never sent again. */
function broken(doc: AutoDoc, reason: string): AutoState {
  const now = Date.now(), { step } = doc.state, today = getAuto(doc.stock);
  if (step === "check" || step === "arrive") return afterCounts(doc, { ok: false, code: "app", reason }, now);
  if (step === "submit") return afterSubmit(doc, { ok: false, code: "app", reason, submitted: 0, left: 0 }, now);
  if (today.state.step === "uploading") return { ...resumed(today, now), last: { at: now, text: `The upload stopped: ${reason}`, err: true } };
  return afterUpload(doc, { files: 0, failed: 0, cancelled: false, reason }, now);
}

/** The step's outcome — unless the user turned it off, or off and on, meanwhile: then only what happened is told, without a warning. */
function keep(doc: AutoDoc, next: AutoState): void {
  const now = getAuto(doc.stock);
  const told = next.last === null ? null : { ...next.last, err: false };
  setAuto({ ...now, state: now.state.since === doc.state.since ? next : { ...now.state, last: told } });
  if (next.since === 0 && next.last?.err === true) playWarningSound(); // it turned itself off
  if (next.last !== null) log(autoUploadSpec({ stock: autoSiteOf(doc.stock).name, err: next.last.err, text: next.last.text }));
}

const busy = (g: StockUploadApi): boolean => g.model.uploading || g.model.busy !== null || adobeRunning();

/** Whose step comes now: of the stocks that are on, due, and have their folder open, the one that waits longest. */
function nextDue(g: StockUploadApi): AutoDoc | undefined {
  const now = Date.now(), open = openFolder(g);
  return autoDocs().filter((doc) => isOn(doc) && dueAt(doc, now) <= now && !folderAway(doc, open)).sort((a, b) => a.state.nextAt - b.state.nextAt)[0];
}

/** Whose step each run is. */
const STEP_OF: Partial<Record<AdobeJob, { stock: AutoStockId; steps: readonly AutoStep[]; told: (doc: AutoDoc, end: AdobeEnd) => AutoState }>> = {
  submit: { stock: "adobe-stock", steps: ["submit"], told: submitted }, counts: { stock: "adobe-stock", steps: ["check", "arrive"], told: looked },
  shutterstock: { stock: "shutterstock", steps: ["submit"], told: submitted }, "shutter-counts": { stock: "shutterstock", steps: ["check", "arrive"], told: looked },
  "123rf": { stock: "123rf", steps: ["submit"], told: submitted }, "rf123-counts": { stock: "123rf", steps: ["check"], told: looked },
};

interface Work { doc: AutoDoc; done: () => Promise<AutoState> }

/** The step that was at work when the page was loaded again: its run goes on in the helper, only its end is awaited. */
function foundWork(): Work | null {
  const run = takeFoundRun(), step = run === null ? undefined : STEP_OF[run.job];
  if (run === null || step === undefined) return null;
  const doc = getAuto(step.stock);
  return isOn(doc) && step.steps.includes(doc.state.step) ? { doc, done: async () => step.told(doc, await run.end) } : null;
}

function nextWork(g: StockUploadApi): Work | null {
  const doc = busy(g) ? undefined : nextDue(g);
  return doc === undefined ? null : { doc, done: () => DO[doc.state.step](g, doc) };
}

export async function autoTick(g: StockUploadApi): Promise<void> {
  const work = working === null ? foundWork() ?? nextWork(g) : null;
  if (work === null) return;
  const { doc } = work;
  working = doc.stock;
  try {
    keep(doc, await work.done());
  } catch (error) {
    keep(doc, broken(doc, error instanceof Error ? error.message : String(error)));
  } finally {
    working = null;
  }
}

/** For tests: forgets a step in flight, as a reload does. */
export function resetAutoTick(): void { working = null; }
