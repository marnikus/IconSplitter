// factoryrun.ts — ▶ Run of an upload factory (2026-12-22,
// docs/current/sor/stock-upload-factory.md). It sends exactly the plan the
// window shows (factorydraw.ts): that preview beside the button is the
// confirmation (RULE 20). The lines go one after another, as the chain the user
// did by hand: each is its own upload run with its own record in Upload history,
// so Cancel leaves finished lines finished. For the user it is ONE run — one
// start, one bar over all lines, one Cancel. Files that fail hold nothing back; only
// a run of which nothing arrives stops: a refused sign-in is not tried for every line.

import { notReadYet } from "../ui/databasewords";
import type { DirHandleLike } from "../lib/fs";
import { boundRootPathInfo } from "../lib/knownroots";
import type { CreativeOutcome } from "../lib/stockupload/creativemarket";
import { rf123AfterRun } from "../lib/stockupload/rf123";
import { creativeRefusal } from "./creativesettings";
import type { FactoryPlan, LinePlan } from "./factorydraw";
import { lineText, type UploadFactory } from "./factorymodel";
import { newUploadRunHistory, saveUploadRunHistory, type UploadRunHistoryDrafts } from "./historyrecord";
import { plannedItems, type ItemCount } from "./itemcount";
import { readFtpCredentials } from "./keystore";
import { executeStockUploadBatch } from "./runupload";
import { abortStart, budgetFor, depsFor, needsSavedSignIn, startProgress, type OpsCtx } from "./uploadops";

interface FactoryRun {
  c: OpsCtx;
  factory: UploadFactory;
  plan: FactoryPlan;
  root: DirHandleLike;
  runId: string;
  controller: AbortController;
  gettyMaxBytes?: number;
  /** Started by ⏱ Auto upload, which does what comes next itself. */
  quiet: boolean;
}

/** What became of one line; `broken` = it ended by an error of the app, not of a file; `cancelled` = Cancel, also in the robot's own bar. */
interface LineResult { icons: number; files: number; failed: number; lastError: string | null; broken: boolean; cancelled: boolean; creative?: CreativeOutcome }
type LineOutcome = LineResult | "nothing ready" | "not started";

/** The whole run in numbers, for ⏱ Auto upload; `reason` = what went wrong, if anything did. */
export interface FactoryEnd { files: number; failed: number; cancelled: boolean; reason: string | null; /** Creative Market: its products, of all lines. */ creative?: CreativeOutcome }

/** This many files refused and none taken: it is the connection or the sign-in, not the files. */
const HOPELESS = 3;

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Everything Upload history keeps of this line, and the icons and files it counted. */
function countsOf(history: UploadRunHistoryDrafts, stockId: string): Pick<LineResult, "icons" | "files" | "failed"> {
  const draft = history.byTarget.get(stockId);
  const files = draft?.files ?? [];
  return { icons: new Set(files.map((f) => f.itemId)).size, files: files.length, failed: draft?.failedCount ?? 0 };
}

/** The real icons of all lines, `done` of them through. */
const iconsOf = (plan: FactoryPlan, done: number): ItemCount => ({ ...plannedItems(plan.lines.map((l) => l.plan)), done });

/** One line as one upload run; `before` = the files and icons of the lines above it, for the shared bar. */
async function runLine(run: FactoryRun, k: number, before: { files: number; icons: number }): Promise<LineResult> {
  const { c, factory, plan } = run, line = plan.lines[k];
  const history = newUploadRunHistory(boundRootPathInfo(run.root).path);
  const where = `line ${k + 1} of ${plan.lines.length}`, runId = run.runId;
  const deps = depsFor(c, run.root, {
    runId, signal: run.controller.signal, gettyMaxBytes: run.gettyMaxBytes, randomize: c.model.prefs.randomBatches, quiet: run.quiet,
    shown: (step) => ({ ...step, done: before.files + step.done, total: plan.files, items: iconsOf(plan, before.icons + (step.items?.done ?? 0)), label: `${factory.name} · ${where} · ${step.label}` }),
  }, history);
  const got = await executeStockUploadBatch(line.plan, deps)
    .catch((error) => ({ lastError: error instanceof Error ? error.message : String(error), cancelled: false, creative: undefined, broken: true }));
  const { lastError, creative } = got, cancelled = got.cancelled || run.controller.signal.aborted, broken = "broken" in got || creative?.broken === true;
  const note = `Factory “${factory.name}” · ${where} · ${lineText(line.line, c.rowBadges.catalog)} · ${line.line.count} random`;
  saveUploadRunHistory(line.plan, history, { runId: `${runId}-${k + 1}`, cancelled }, note);
  return { ...countsOf(history, plan.stock.id), lastError, broken, cancelled, creative };
}

async function runLines(run: FactoryRun): Promise<LineOutcome[]> {
  const outcomes: LineOutcome[] = [];
  const before = { files: 0, icons: 0 };
  let arrived = 0, refused = 0, stopped = false;
  for (const [k, line] of run.plan.lines.entries()) {
    if (stopped || run.controller.signal.aborted) { outcomes.push("not started"); continue; }
    if (line.plan.tasks.length === 0) { outcomes.push("nothing ready"); continue; }
    const result = await runLine(run, k, { ...before });
    before.files += line.plan.tasks.length;
    before.icons += line.icons;
    arrived += result.files;
    refused += result.creative === undefined ? result.failed : 0; // products fail one by one: the robot itself says when it is hopeless
    stopped = result.broken || result.cancelled || (arrived === 0 && refused >= HOPELESS);
    outcomes.push(result);
  }
  return outcomes;
}

function outcomeText(outcome: LineOutcome, line: LinePlan): string {
  if (outcome === "not started") return outcome;
  if (outcome === "nothing ready") return "nothing was ready";
  const notes = [
    line.icons < line.line.count ? `only ${line.icons} were ready` : "",
    outcome.failed > 0 ? `${plural(outcome.failed, "file")} failed: ${outcome.lastError ?? "no reason given"}` : outcome.lastError ?? "",
  ].filter((n) => n !== "");
  return `${outcome.icons} of ${line.line.count}${notes.length === 0 ? "" : ` (${notes.join("; ")})`}`;
}

/** The products of all lines together; undefined = another stock. */
function productsOf(done: readonly LineResult[]): CreativeOutcome | undefined {
  const all = done.flatMap((r) => r.creative ?? []);
  return all.length === 0 ? undefined : { publish: all[0].publish, asked: all.reduce((n, c) => n + c.asked, 0), products: all.flatMap((c) => c.products) };
}

const troubleOf = (done: readonly LineResult[]): string | null => done.find((r) => r.lastError !== null)?.lastError ?? null;

/** The bar stays with what every line sent, until it is closed. */
function finish(run: FactoryRun, outcomes: readonly LineOutcome[]): FactoryEnd {
  const { c, plan, factory } = run;
  const done = outcomes.filter((o): o is LineResult => typeof o === "object");
  const sum = (of: (r: LineResult) => number) => done.reduce((n, r) => n + of(r), 0);
  const cancelled = run.controller.signal.aborted || done.some((r) => r.cancelled), creative = productsOf(done);
  const failed = sum((r) => r.failed), stopped = outcomes.includes("not started") || cancelled;
  const lines = outcomes.map((o, k) => `line ${k + 1}: ${outcomeText(o, plan.lines[k])}`).join(" · ");
  const files = sum((r) => r.files), reason = troubleOf(done), trouble = failed > 0 || reason !== null;
  const label = `Factory “${factory.name}”${stopped ? " stopped" : ""}: ${plural(sum((r) => r.icons), "icon")} uploaded to ${plan.stock.name} — ${lines}${run.quiet ? "" : rf123AfterRun(plan.stock, files)}`;
  c.dispatch({ type: "patch", patch: { uploading: false, progress: {
    runId: run.runId, done: files, total: plan.files, items: iconsOf(plan, sum((r) => r.icons)), label, complete: true, failed, stopped: cancelled,
  } } });
  c.say(trouble && files > 0 ? `⚠ ${label}` : label, trouble && files === 0);
  return { files, failed, cancelled, reason, ...(creative === undefined ? {} : { creative }) };
}

/** Why the stock cannot be reached now; checked once, before the first line. */
async function startFailure(run: FactoryRun): Promise<string | null> {
  const { stock } = run.plan;
  if (needsSavedSignIn(stock) && await readFtpCredentials(stock.id) === null) return `No saved sign-in for ${stock.name} — save it in the stock panel first`;
  const budget = await budgetFor(run.c, [stock]);
  run.gettyMaxBytes = budget.gettyMaxBytes;
  return budget.failure;
}

const nothingSent = (reason: string): FactoryEnd => ({ files: 0, failed: 0, cancelled: false, reason });

/** Why this run cannot start at all, before anything is asked. */
function refusal(c: OpsCtx, plan: FactoryPlan): string | null {
  if (c.model.uploading || c.r.abort.current !== null) return "An upload is already running — wait until it ends, or cancel it";
  return plan.problem ?? creativeRefusal([plan.stock]) ?? (c.r.root.current === null ? notReadYet() : null);
}

/** All lines, once the stock can be reached. */
async function runNow(run: FactoryRun): Promise<FactoryEnd> {
  const failure = await startFailure(run);
  if (failure === null || run.controller.signal.aborted) return finish(run, await runLines(run));
  abortStart(run.c, failure);
  return nothingSent(failure);
}

/** `quiet` = started by ⏱ Auto upload: a window the user has open stays open. */
export async function runFactory(c: OpsCtx, factory: UploadFactory, plan: FactoryPlan, quiet = false): Promise<FactoryEnd> {
  const no = refusal(c, plan), root = c.r.root.current;
  if (no !== null || root === null) { c.say(no ?? "", true); return nothingSent(no ?? ""); }
  const run: FactoryRun = { c, factory, plan, root, runId: crypto.randomUUID(), controller: new AbortController(), quiet };
  c.r.abort.current = run.controller; // before anything is asked: a second click finds it, and Cancel reaches it
  c.dispatch(startProgress(run.runId, plan.files, iconsOf(plan, 0), quiet));
  try {
    return await runNow(run);
  } catch (error) {
    const reason = `Factory “${factory.name}” could not run — ${error instanceof Error ? error.message : String(error)}`;
    abortStart(c, reason);
    return nothingSent(reason);
  } finally {
    c.r.abort.current = null;
  }
}
