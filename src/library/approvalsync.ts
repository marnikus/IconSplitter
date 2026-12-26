// approvalsync.ts — approvals reach the library database by themselves
// (2026-12-18, stage 3 of docs/current/sor/library-db.md; user: "SVG saved as
// approved, then it goes in the DB"). Every item decision the app writes is
// announced (svg/reviewundo `onSvgReviewsWritten`) — a click in any tab, an
// Undo, a Redo. In Database mode this follower:
//   * approved  → finds the item's icon by a scan of ITS OWN folder only
//                 (lib/narrowroot; the same rules as a full scan) and saves it
//                 whole: SVG code, words, pair / export / index documents;
//   * otherwise → removes the item from the database.
// So taking an approval back — also by Undo — takes the icon out again, and the
// database's own journal can still bring any of it back.
// On Folders nothing is sent. Nothing here throws; a refusal is logged with its
// reason (never a key, a prompt or file content).
import { useEffect } from "react";
import { beginFileLoad } from "../lib/fileload";
import { readTextAt, type DirHandleLike } from "../lib/fs";
import { putIcons, removeIcons, type LibraryIcon } from "../lib/library/client";
import { importBatches, libraryIconOf } from "../lib/library/importplan";
import { mapLimited } from "../lib/limiter";
import { narrowRoot } from "../lib/narrowroot";
import { exportDirOf } from "../lib/upload/export";
import { log } from "../log/logstore";
import { libraryMode } from "../state/librarymode";
import { onSvgReviewsWritten, reviewPlaceOf, type SvgReviewRec } from "../svg/reviewundo";
import { discoverBuilderAssets, type BuilderDiscovery } from "../svgBuilder/discovery";
import { loadBridgeConfig } from "../upload/configstore";

export interface SyncResult { saved: number; removed: number; notReady: number; failed: string | null }
export interface SyncPlace { root: DirHandleLike; metaPath: string }
export interface SyncIo { placeOf: (rec: SvgReviewRec) => Promise<SyncPlace | null> }

/** What is new in the database: these icons (2026-12-25: a listener asks for no more than it needs), or "all" — another database, an import, a revert. */
export type LibraryNews = "all" | { saved: readonly string[]; removed: readonly string[] };
const listeners = new Set<(news: LibraryNews) => void>();
/** Called after the database's content changed here. */
export function onLibraryChanged(fn: (news: LibraryNews) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Nothing said = the content changed some other way (a revert in the history window): everything may be new. */
export function announceLibraryChanged(news: LibraryNews = "all"): void {
  for (const fn of [...listeners]) fn(news);
}

const dirOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

async function docAt(root: DirHandleLike, path: string): Promise<unknown> {
  try { const text = await readTextAt(root, path); return text === null ? null : JSON.parse(text) as unknown; } catch { return null; }
}

/** The approved items of one folder: the folder is read once, however many of its icons were approved. */
interface FolderJob { root: DirHandleLike; dir: string; ids: string[] }

/** Folders read at a time, and folders per group: a group is saved before the next is read. */
const AT_ONCE = 6;
const GROUP = 24;

async function foldersOf(recs: readonly SvgReviewRec[], io: SyncIo): Promise<{ jobs: FolderJob[]; notReady: number }> {
  const jobs = new Map<string, FolderJob>();
  let notReady = 0;
  for (const rec of recs) {
    const place = await io.placeOf(rec).catch(() => null);
    if (place === null) { notReady += 1; continue; }
    const dir = dirOf(place.metaPath), key = `${rec.at?.handleKey ?? ""}\0${dir}`, job = jobs.get(key);
    if (job === undefined) jobs.set(key, { root: place.root, dir, ids: [rec.id] }); else job.ids.push(rec.id);
  }
  return { jobs: [...jobs.values()], notReady };
}

/** One item's icon as the scan of its own folder found it; null when it has no usable approved SVG (yet). */
async function iconOf(id: string, root: DirHandleLike, found: BuilderDiscovery): Promise<LibraryIcon | null> {
  const asset = found.assets.find((a) => a.id === id);
  if (asset === undefined) return null;
  const svg = await readTextAt(root, asset.svgPath).catch(() => null);
  if (svg === null || svg === "") return null;
  const [pair, exportRecord] = await Promise.all([docAt(root, asset.metaPath), docAt(root, `${exportDirOf(dirOf(asset.svgPath))}/export.json`)]);
  return libraryIconOf(asset, { svg, root: root.name, pair, exportRecord, index: found.index.get(id) ?? null, usage: found.usage.get(id) });
}

async function iconsOf(job: FolderJob): Promise<(LibraryIcon | null)[]> {
  const found = await discoverBuilderAssets(narrowRoot(job.root, job.dir)).catch(() => null);
  return Promise.all(job.ids.map((id) => (found === null ? null : iconOf(id, job.root, found).catch(() => null))));
}

/** `untold`: icons just removed that no listener heard of yet — the first saved group tells of them too. */
interface Saving extends Omit<SyncResult, "removed"> { untold: string[] }

/** Reads and saves the approved items group by group; the first refusal ends it. */
async function saveApproved(recs: readonly SvgReviewRec[], io: SyncIo, base: string, untold: string[]): Promise<Saving> {
  const { jobs, notReady } = await foldersOf(recs, io);
  const out: Saving = { saved: 0, notReady, failed: null, untold };
  const load = beginFileLoad("library", "Saving approved icons to the database", { total: recs.length - notReady, delayMs: 400 });
  try {
    for (let i = 0; i < jobs.length && out.failed === null; i += GROUP) {
      const read = (await mapLimited(jobs.slice(i, i + GROUP), AT_ONCE, async (job) => { const got = await iconsOf(job); load.settle(got.length); return got; })).flat();
      out.notReady += read.filter((icon) => icon === null).length;
      await putAll(read.filter((icon): icon is LibraryIcon => icon !== null), base, out);
    }
  } finally {
    load.end();
  }
  return out;
}

async function putAll(icons: readonly LibraryIcon[], base: string, out: Saving): Promise<void> {
  for (const batch of importBatches(icons)) {
    const put = await putIcons(batch, base);
    if (!put.ok) { out.failed = put.reason; return; }
    out.saved += batch.length;
    announceLibraryChanged({ saved: batch.map((icon) => icon.id), removed: out.untold.splice(0) });
  }
}

/** Takes the items that are no longer approved out of the database. */
async function removeGone(ids: readonly string[], base: string): Promise<Pick<SyncResult, "removed" | "failed">> {
  if (ids.length === 0) return { removed: 0, failed: null };
  const cut = await removeIcons([...ids], base);
  return cut.ok ? { removed: ids.length, failed: null } : { removed: 0, failed: cut.reason };
}

/** Follows the decisions into the database (Database mode only). Answers what happened; never throws. */
export async function syncReviewsToLibrary(recs: readonly SvgReviewRec[], io: SyncIo = { placeOf: reviewPlaceOf }): Promise<SyncResult> {
  if (libraryMode() !== "database" || recs.length === 0) return { saved: 0, removed: 0, notReady: 0, failed: null };
  const base = loadBridgeConfig().url;
  const gone = recs.filter((r) => r.review !== "approved").map((r) => r.id);
  const cut = await removeGone(gone, base);
  const { untold, ...put } = await saveApproved(recs.filter((r) => r.review === "approved"), io, base, cut.removed > 0 ? gone : []);
  if (untold.length > 0) announceLibraryChanged({ saved: [], removed: untold });
  return { ...put, removed: cut.removed, failed: put.failed ?? cut.failed };
}

/** One approved icon saved now (the note on its row, svg/DbNoteLine.tsx); null when it is, else why not. */
export async function saveApprovedIcon(rec: SvgReviewRec, io?: SyncIo): Promise<string | null> {
  const out = await syncReviewsToLibrary([rec], io);
  report(out);
  return out.saved > 0 ? null : out.failed ?? "its approved SVG was not found in the folder";
}

/** Several approved icons saved now (library/autosave.ts): which of them are, and why the database refused the others. */
export async function saveApprovedIcons(recs: readonly SvgReviewRec[], io: SyncIo): Promise<{ saved: ReadonlySet<string>; failed: string | null }> {
  const saved = new Set<string>();
  const stop = onLibraryChanged((news) => { if (news !== "all") for (const id of news.saved) saved.add(id); });
  const out = await syncReviewsToLibrary(recs, io).finally(stop);
  report(out);
  return { saved, failed: out.failed };
}

function report(out: SyncResult): void {
  if (out.notReady > 0) log({ level: "warn", feature: "library", action: "approval-sync-left-out", detail: `Database: ${out.notReady} approved icon(s) not saved — no approved SVG found in the folder` });
  if (out.failed !== null) log({ level: "error", feature: "library", action: "approval-sync-failed", detail: `The database did not follow a decision — ${out.failed}` });
  else if (out.saved + out.removed > 0) log({ feature: "library", action: "approval-sync", detail: `Database: ${out.saved} icon(s) saved, ${out.removed} removed` });
}

/** Mounted once in the shell: every written decision is followed while the app is on Database. */
export function useLibraryApprovalSync(): void {
  useEffect(() => onSvgReviewsWritten((recs) => { void syncReviewsToLibrary(recs).then(report); }), []);
}
