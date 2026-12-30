// creativetransfer.ts — an upload to Creative Market (2026-12-26, docs/current/sor/stock-upload-creative-market.md):
// every icon or artboard of the plan becomes one product. First each one's ZIP and previews are made and handed to the
// local helper, then ONE run of its robot makes the products; its live state is shown on the upload's own bar.

import { giveCreativeFile } from "../lib/stockupload/adobewebclient";
import { CREATIVE_MOST, creativeFormOf, creativeProductOf, isMade, type CreativeForm, type CreativeMade, type CreativeOutcome, type CreativeProduct } from "../lib/stockupload/creativemarket";
import { pluginRefusal } from "../lib/stockupload/creativeplugin";
import { pricesFor, siteNames } from "../lib/stockupload/creativeprices";
import { subscribeProcess } from "../lib/processslot";
import { readTextAt } from "../lib/fs";
import { isSheetItem, itemIconCount, isLineStroke } from "../lib/stockupload/itemstyle";
import type { PlannedTransfer, StockUploadPlan } from "../lib/stockupload/plan";
import { CREATIVE_TITLE_MOST } from "../lib/stockupload/shorttitle";
import type { ExportedItem, StockFtpPreset } from "../lib/stockupload/types";
import { buildRepresentationZip, packFiles, type PackedFile } from "../lib/stockupload/zippack";
import { withDrawnPicture } from "../library/sheetpicture";
import { adobeRunning, adobeSlot, makeCreativeProducts, stopAdobeRun } from "./adoberun";
import type { ItemTracker, RunCounters, UploadBatchDeps } from "./batchtypes";
import { drawCreativePreviews } from "./creativepreview";
import { creativeRefusal, loadCreativeSettings } from "./creativesettings";
import { chosenWay, creativeWay } from "./creativeway";
import { creativeTitleOf, withoutCreativeTitle } from "./creativetitles";
import { writeCreativeTitles } from "./creativetitlerun";
import { creativeNow } from "./creativewords";
import { groupEspTasks } from "./esptransfer";
import { buildTrackers } from "./filetransfers";
import { markUploadInFlight } from "./journal";
import { flushTargetStatuses, recordTaskResult } from "./statusflush";
import { resolveTransferBytes, type TransferPayload } from "./transferpayload";

interface CreativeRun {
  plan: StockUploadPlan; target: StockFtpPreset; deps: UploadBatchDeps; counters: RunCounters; trackers: Map<string, ItemTracker>;
  outcome: CreativeOutcome;
  /** Why Gemini wrote no title for some; null = it did, or was not asked. */ noTitle: string | null;
}
interface Ready { tasks: PlannedTransfer[]; product: CreativeProduct }
type Prepared = { ok: true; product: CreativeProduct } | { ok: false; reason: string };
const no = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });

/** All chosen files of the item in one ZIP; ZIP alone means the package's own. */
async function saleZip({ plan, target, deps }: CreativeRun, item: ExportedItem, files: readonly PlannedTransfer[]): Promise<TransferPayload> {
  if (files.length === 0) return buildRepresentationZip(deps.root, item);
  const packed: PackedFile[] = [];
  for (const task of files) {
    const got = await resolveTransferBytes(deps.root, item, task, plan.combineByTarget?.[target.id] ?? plan.combineTitleDescription);
    if (!got.ok) return got;
    packed.push({ fileName: task.fileName, bytes: got.bytes });
  }
  return { ok: true, bytes: await packFiles(packed) };
}

/** Hands files over, in this order; the words they are known by, or why one was not taken. */
async function handOver({ deps }: CreativeRun, files: ReadonlyArray<[name: string, bytes: Uint8Array]>): Promise<{ ok: true; words: string[] } | { ok: false; reason: string }> {
  const words: string[] = [];
  for (const [name, bytes] of files) {
    const got = await giveCreativeFile(deps.bridgeUrl, name, bytes, deps.signal);
    if (!got.ok) return got;
    words.push(got.file);
  }
  return { ok: true, words };
}

/** One product: its files are with the helper afterwards, not in this page's memory. */
async function prepare(run: CreativeRun, item: ExportedItem, tasks: readonly PlannedTransfer[]): Promise<Prepared> {
  const { deps } = run, { metadata } = item.record, title = creativeTitleOf(item);
  if (title === null) return no(`its title is longer than ${CREATIVE_TITLE_MOST} characters, and there is no short one for Creative Market${run.noTitle === null ? "" : `: ${run.noTitle}`}`);
  const svg = item.files.svg === null ? null : await readTextAt(deps.root, item.files.svg.relPath);
  if (svg === null || metadata === null) return no("it has no SVG to draw the previews from");
  const previews = await drawCreativePreviews(svg, isSheetItem(item));
  if (previews === null) return no("its previews could not be drawn from the SVG");
  const files = tasks.filter((t) => t.format !== "zip"), zip = await saleZip(run, item, files);
  if (!zip.ok) return zip;
  const given = await handOver(run, [[`${item.stem}.zip`, zip.bytes], ...previews.map((jpg, k): [string, Uint8Array] => [`${item.stem}${k === 0 ? "" : "_white"}.jpg`, jpg])]);
  if (!given.ok) return given;
  const { width, height } = withDrawnPicture(item.record, svg, item.stem).jpeg, prices = siteNames(pricesFor(loadCreativeSettings(), itemIconCount(item)));
  return { ok: true, product: creativeProductOf({ id: item.id, title, metadata, packed: files.map((t) => t.fileName), size: { width, height }, prices, files: { sale: given.words[0], previews: given.words.slice(1) }, strokes: isLineStroke(item) }) };
}

function record({ target, trackers, counters, deps }: CreativeRun, tasks: readonly PlannedTransfer[], res: { ok: true } | { ok: false; reason: string }): void {
  for (const task of tasks) recordTaskResult(task, res, { target, trackers, counters, deps });
}

/** Titles too long for the site get their short twin first, all in one question. */
async function shortenTitles(run: CreativeRun, items: readonly ExportedItem[]): Promise<void> {
  const long = withoutCreativeTitle(items), { deps, counters, target } = run;
  if (long.length === 0) return;
  deps.onProgress?.({ done: counters.done, total: counters.total, phase: "uploading", label: `${target.name} · Gemini writes ${long.length} short title${long.length === 1 ? "" : "s"}` });
  run.noTitle = (await writeCreativeTitles(long, { signal: deps.signal })).reason;
}

/** Every item's product, one after the other; an item that cannot be one is told why and left out. */
async function prepareAll(run: CreativeRun, groups: readonly PlannedTransfer[][]): Promise<Ready[]> {
  const { deps, counters, target } = run, items = new Map(run.plan.selectedRows.map((row) => [row.id, row]));
  const ready: Ready[] = [];
  await shortenTitles(run, groups.slice(0, CREATIVE_MOST).flatMap((tasks) => items.get(tasks[0].itemId) ?? []));
  for (const [k, tasks] of groups.entries()) {
    if (deps.signal.aborted) break;
    const item = items.get(tasks[0].itemId);
    if (k >= CREATIVE_MOST || item === undefined) { record(run, tasks, no(`Creative Market gets at most ${CREATIVE_MOST} products in one upload — send the rest next`)); continue; }
    deps.onProgress?.({ done: counters.done, total: counters.total, phase: "uploading", label: `${target.name} · preparing ZIP and previews ${k + 1} of ${groups.length} · ${item.record.metadata?.title ?? item.stem}` });
    const got = await prepare(run, item, tasks).catch((error) => no(error instanceof Error ? error.message : String(error)));
    if (got.ok) ready.push({ tasks, product: got.product });
    else if (!deps.signal.aborted) record(run, tasks, no(`${tasks[0].stem}: ${got.reason}`));
  }
  return ready;
}

/** The robot's live state on the upload's bar, and the bar's Cancel for the robot. */
function follow({ deps, counters }: CreativeRun, filesEach: number): () => void {
  const base = counters.done;
  const stop = () => stopAdobeRun(deps.bridgeUrl);
  const show = () => {
    const p = adobeSlot.value;
    if (p === null || p.job !== "creative" || p.end !== null) return;
    if (deps.signal.aborted && !p.cancelling) { stop(); return; }
    deps.onProgress?.({ done: Math.min(counters.total, base + (p.live?.submitted ?? 0) * filesEach), total: counters.total, phase: "uploading", label: creativeNow(p) });
  };
  deps.signal.addEventListener("abort", stop);
  const away = subscribeProcess(adobeSlot, show);
  return () => { away(); deps.signal.removeEventListener("abort", stop); };
}

const answerOf = (made: CreativeMade | undefined, otherwise: string): { ok: true } | { ok: false; reason: string } =>
  (made === undefined ? no(otherwise) : isMade(made) ? { ok: true } : no(made.note));

/** The robot's run for all prepared products, and what became of each on its rows. */
async function makeAll(run: CreativeRun, ready: readonly Ready[], form: CreativeForm): Promise<void> {
  const { deps, counters, outcome } = run;
  for (const { product } of ready) markUploadInFlight(product.id, run.target.id);
  const leave = follow(run, ready[0].tasks.length);
  const end = await makeCreativeProducts(deps.bridgeUrl, { products: ready.map((r) => r.product), form, publish: outcome.publish, by: chosenWay() }, deps.quiet).finally(leave);
  outcome.products.push(...end.products ?? []);
  if (!end.ok) outcome.broken = true;
  if (end.code === "cancelled") counters.cancelled = true;
  for (const { tasks, product } of ready) {
    const made = end.products?.find((p) => p.id === product.id);
    if (made === undefined && end.code === "cancelled") continue; // not begun: neither sent nor failed
    record(run, tasks, answerOf(made, end.reason || "the run ended before this product"));
  }
}

const refusalOf = (stock: StockFtpPreset): string | null =>
  creativeRefusal([stock]) ?? (adobeRunning() ? "another run on a stock’s website is working — wait for it, then send again" : null);

/** Asked before anything is prepared: a plugin that is not there is known at once. */
async function noPlugin({ deps, counters, target }: CreativeRun): Promise<string | null> {
  if (await creativeWay(deps.bridgeUrl, deps.signal) !== "plugin") return null;
  deps.onProgress?.({ done: counters.done, total: counters.total, phase: "uploading", label: `${target.name} · looking for the plugin in your Chrome` });
  return pluginRefusal(deps.bridgeUrl, deps.signal);
}

async function sendAll(run: CreativeRun, groups: readonly PlannedTransfer[][]): Promise<void> {
  const form = creativeFormOf(loadCreativeSettings()), why = refusalOf(run.target) ?? await noPlugin(run);
  if (run.deps.signal.aborted) return;
  if (form === null || why !== null) { for (const tasks of groups) record(run, tasks, no(why ?? "")); return; }
  const ready = await prepareAll(run, groups);
  if (ready.length > 0 && !run.deps.signal.aborted) await makeAll(run, ready, form);
}

/** One target of an upload run: no saved sign-in is needed, the user signs in in the robot's window. */
export async function runCreativeTarget(plan: StockUploadPlan, target: StockFtpPreset, deps: UploadBatchDeps, counters: RunCounters): Promise<void> {
  const mine = plan.tasks.filter((t) => t.targetId === target.id);
  if (mine.length === 0) return;
  const groups = groupEspTasks(mine), outcome: CreativeOutcome = { publish: loadCreativeSettings().finish === "publish", asked: groups.length, products: [] };
  const run: CreativeRun = { plan, target, deps, counters, trackers: buildTrackers(mine), outcome, noTitle: null };
  counters.creative = outcome;
  try { await sendAll(run, groups); }
  finally { flushTargetStatuses(target.id, run.trackers); }
}
