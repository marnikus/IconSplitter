// approvalsync.ts — approvals reach the library database by themselves
// (2026-12-18, stage 3 of docs/current/sor/library-db.md; user: "SVG saved as
// approved, then it goes in the DB"). Every item decision the app writes is
// announced (svg/reviewundo `onSvgReviewsWritten`) — a click in any tab, an
// Undo, a Redo. On 📁 Folders this follower:
//   * approved  → finds the item's icon by a scan of ITS OWN folder only
//                 (lib/narrowroot; the same rules as a full scan) and saves it
//                 whole: SVG code, words, pair / export / index documents;
//   * declined  → removes the item from the database with its finished files and
//                 the sheets that have no other icon; the sheets that have others
//                 wait for a new one (2026-12-28, library/iconleaves.ts);
//   * otherwise → ("needs review", the approval taken back) removes the item only:
//                 no stock gets its files, the app asks about them (filelinks.ts).
// An approval brings back what was removed last with the item; one whose file
// is not in a folder (`noFile`, the Undo of its Remove) comes back whole that way.
// So taking an approval back — also by Undo — takes the icon out again, and the
// database's own journal can still bring any of it back.
// On 🗄 Database a decision is written into the database itself and no folder is
// read (2026-12-28, decide.ts). Nothing here throws; a refusal is logged with its
// reason (never a key, a prompt or file content).
import { useEffect } from "react";
import { beginFileLoad } from "../lib/fileload";
import { readTextAt, type DirHandleLike } from "../lib/fs";
import { libraryStatus, putIcons, type LibraryIcon } from "../lib/library/client";
import { indexDocument } from "../lib/iconIndex/record";
import { importBatches, libraryIconOf } from "../lib/library/importplan";
import { mapLimited } from "../lib/limiter";
import { narrowRoot } from "../lib/narrowroot";
import { exportDirOf } from "../lib/upload/export";
import { log } from "../log/logstore";
import { openFolder } from "../state/folderscan";
import { libraryMode } from "../state/librarymode";
import { createReviewPlaces, onSvgReviewsWritten, type SvgReviewRec } from "../svg/reviewundo";
import { discoverBuilderAssets, type BuilderDiscovery } from "../svgBuilder/discovery";
import { loadBridgeConfig } from "../upload/configstore";
import { forgetApprovals, waitForApprovals } from "./approvalretry";
import { removeGone, restore, type Back } from "./decide";
import { newsWithSheets } from "./iconleaves";
import { announceLibraryChanged, onLibraryChanged } from "./news";
import { takenFrom } from "./takenfrom";

export interface SyncResult { saved: number; removed: number; notReady: number; failed: string | null }
export interface SyncPlace { root: DirHandleLike; metaPath: string }
export interface SyncIo { placeOf: (rec: SvgReviewRec) => Promise<SyncPlace | null> }

export { announceLibraryChanged, onLibraryChanged, type LibraryNews } from "./news";

const dirOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

async function docAt(root: DirHandleLike, path: string): Promise<unknown> {
  try { const text = await readTextAt(root, path); return text === null ? null : JSON.parse(text) as unknown; } catch { return null; }
}

/** The approved items of one folder: the folder is read once, however many of its icons were approved. */
interface FolderJob { root: DirHandleLike; dir: string; ids: string[] }

/** Folders read at a time, and folders per group: a group is saved while the next is read, never two. `fast` = through the helper (2026-12-26, state/folderscan). */
const PACE = { slow: { atOnce: 6, group: 24 }, fast: { atOnce: 200, group: 200 } };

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
async function iconOf(id: string, { root, from }: { root: DirHandleLike; from: DirHandleLike }, found: BuilderDiscovery): Promise<LibraryIcon | null> {
  const asset = found.assets.find((a) => a.id === id);
  if (asset === undefined) return null;
  const svg = await readTextAt(from, asset.svgPath).catch(() => null);
  if (svg === null || svg === "") return null;
  const index = found.index.get(id);
  const [pair, exportRecord, folder] = await Promise.all([docAt(from, asset.metaPath), docAt(from, `${exportDirOf(dirOf(asset.svgPath))}/export.json`), takenFrom(root, from, asset.metaPath)]);
  return libraryIconOf(asset, { svg, root: root.name, folder, pair, exportRecord, index: index === undefined ? null : indexDocument(index), usage: found.usage.get(id) });
}

/** `from`: the job's root as it is read now. */
async function iconsOf(job: FolderJob, from: DirHandleLike): Promise<(LibraryIcon | null)[]> {
  const found = await discoverBuilderAssets(narrowRoot(from, job.dir)).catch(() => null);
  return Promise.all(job.ids.map((id) => (found === null ? null : iconOf(id, { root: job.root, from }, found).catch(() => null))));
}

/** A folder inside another one that is read anyway is read with it: an icon's styles lie in folders of its own (2026-12-26). */
function joined(jobs: readonly FolderJob[]): FolderJob[] {
  const at = new Map(jobs.map((job) => [job.dir, job]));
  const outer = (dir: string): FolderJob | undefined => {
    const parts = dir.split("/");
    for (let n = 0; n < parts.length; n++) { const job = at.get(parts.slice(0, n).join("/")); if (job !== undefined && job.dir !== dir) return job; }
    return undefined;
  };
  return jobs.filter((job) => { const around = outer(job.dir); around?.ids.push(...job.ids); return around === undefined; });
}

/** The jobs of one root after another: its folders are listed together. */
function byRoot(jobs: readonly FolderJob[]): Map<DirHandleLike, FolderJob[]> {
  const out = new Map<DirHandleLike, FolderJob[]>();
  for (const job of jobs) { const own = out.get(job.root); if (own === undefined) out.set(job.root, [job]); else own.push(job); }
  for (const [root, own] of out) out.set(root, joined(own));
  return out;
}

/** `untold`: icons just removed that no listener heard of yet — the first saved group tells of them too. */
interface Saving extends Omit<SyncResult, "removed"> { untold: string[] }

/** Reads and saves the approved items group by group; the first refusal ends it. */
async function saveApproved(recs: readonly SvgReviewRec[], io: SyncIo, base: string, untold: string[]): Promise<Saving> {
  const { jobs, notReady } = await foldersOf(recs, io);
  const out: Saving = { saved: 0, notReady, failed: null, untold };
  const load = beginFileLoad("library", "Saving approved icons to the database", { total: recs.length - notReady, delayMs: 400 });
  try {
    for (const [root, own] of byRoot(jobs)) await saveFrom(root, own, { base, out, read: (n) => load.settle(n) });
  } finally {
    load.end();
  }
  return out;
}

async function saveFrom(root: DirHandleLike, jobs: readonly FolderJob[], to: { base: string; out: Saving; read: (icons: number) => void }): Promise<void> {
  if (to.out.failed !== null) return;
  const folder = await openFolder(root, jobs.map((job) => job.dir)), pace = folder.fast ? PACE.fast : PACE.slow;
  let saving = Promise.resolve();
  try {
    for (let i = 0; i < jobs.length && to.out.failed === null; i += pace.group) {
      const read = (await mapLimited(jobs.slice(i, i + pace.group), pace.atOnce, async (job) => { const got = await iconsOf(job, folder.from); to.read(got.length); return got; })).flat();
      to.out.notReady += read.filter((icon) => icon === null).length;
      await saving;
      if (to.out.failed === null) saving = putAll(read.filter((icon): icon is LibraryIcon => icon !== null), to.base, to.out);
    }
  } finally {
    await saving;
    folder.close();
  }
}

/** One group's icons, told of once: every telling draws the whole list again (2026-12-26). */
async function putAll(icons: readonly LibraryIcon[], base: string, out: Saving): Promise<void> {
  const saved: string[] = [];
  for (const batch of importBatches(icons)) {
    const put = await putIcons(batch, base);
    if (!put.ok) { out.failed = put.reason; break; }
    if (put.value.saved === 0) { out.failed = "the database has these icons already, from the folder they were made in — change them there"; break; } // aliases.mjs (2026-12-26)
    saved.push(...batch.map((icon) => icon.id));
  }
  out.saved += saved.length;
  if (saved.length > 0) announceLibraryChanged({ saved, removed: out.untold.splice(0) });
}

const NOTHING: SyncResult = { saved: 0, removed: 0, notReady: 0, failed: null };

/** Follows the decisions made on 📁 Folders into the database. Answers what happened; never throws. */
export const syncReviewsToLibrary = (recs: readonly SvgReviewRec[], io?: SyncIo): Promise<SyncResult> =>
  (libraryMode() === "database" ? Promise.resolve(NOTHING) : follow(recs, io ?? { placeOf: createReviewPlaces() }));

async function follow(recs: readonly SvgReviewRec[], io: SyncIo): Promise<SyncResult> {
  if (recs.length === 0) return NOTHING;
  const base = loadBridgeConfig().url, there = await libraryStatus(base);
  if (!there.available) return { ...NOTHING, failed: there.reason ?? "no library database" }; // before any folder is read for it
  const gone = recs.filter((r) => r.review !== "approved"), approved = recs.filter((r) => r.review === "approved");
  const cut = await removeGone(gone, base);
  const { untold, ...put } = await saveApproved(approved.filter((r) => r.noFile !== true), io, base, cut.removed > 0 ? gone.map((r) => r.id) : []);
  const back: Pick<Back, "icons" | "sheets"> = put.failed !== null ? { icons: [], sheets: [] } : await restore(approved.filter((r) => r.noFile === true).map((r) => r.id), approved.map((r) => r.id), base);
  const sheets = newsWithSheets(cut.sheets, back.sheets);
  if (sheets.sheets !== undefined || untold.length + back.icons.length > 0) announceLibraryChanged({ saved: back.icons, removed: untold, ...sheets });
  return { ...put, saved: put.saved + back.icons.length, removed: cut.removed, failed: put.failed ?? cut.failed };
}

/** One approved icon saved now (the note on its row, svg/DbNoteLine.tsx); null when it is, else why not. */
export async function saveApprovedIcon(rec: SvgReviewRec, io?: SyncIo): Promise<string | null> {
  const out = await syncReviewsToLibrary([rec], io);
  report(out);
  return out.saved > 0 ? null : out.failed ?? "its approved SVG was not found in the folder";
}

/** `run`'s result, with the icons it saved (or brought back): they are told of, not counted. */
async function tracked(run: () => Promise<SyncResult>): Promise<{ out: SyncResult; saved: ReadonlySet<string> }> {
  const saved = new Set<string>();
  const stop = onLibraryChanged((news) => { if (news !== "all") for (const id of news.saved) saved.add(id); });
  const out = await run().finally(stop);
  report(out);
  return { out, saved };
}

/** Several approved icons saved now from the folder they were changed in (library/autosave.ts), also when the app went to 🗄 Database meanwhile: which of them are, and why the database refused the others. */
export async function saveApprovedIcons(recs: readonly SvgReviewRec[], io: SyncIo = { placeOf: createReviewPlaces() }): Promise<{ saved: ReadonlySet<string>; failed: string | null }> {
  const { out, saved } = await tracked(() => follow(recs, io));
  return { saved, failed: out.failed };
}

/**
 * Decisions just written (2026-12-30) into pair files are followed into the database — by where they were written, so also a
 * batch of 📁 Folders that ended after the switch went to 🗄 Database (it was dropped in silence). One written into the
 * database itself (`database`) needs nothing. A newer decision ends what waited for its icon; an approval the database did not
 * take waits and is tried again (approvalretry.ts) — never lost in silence. Never throws.
 */
export async function followDecisions(recs: readonly SvgReviewRec[], io?: SyncIo): Promise<void> {
  forgetApprovals(recs.map((r) => r.id));
  const written = recs.filter((r) => r.database !== true), own = io ?? { placeOf: createReviewPlaces() };
  if (written.length === 0) return;
  const { out, saved } = await tracked(() => follow(written, own));
  waitForApprovals(written.filter((r) => r.review === "approved" && !saved.has(r.id)), out.failed, (again) => saveApprovedIcons(again, own));
}

function report(out: SyncResult): void {
  if (out.notReady > 0) log({ level: "warn", feature: "library", action: "approval-sync-left-out", detail: `Database: ${out.notReady} approved icon(s) not saved — no approved SVG found in the folder` });
  if (out.failed !== null) log({ level: "warn", feature: "library", action: "approval-sync-failed", detail: `The database did not follow a decision — ${out.failed}` });
  else if (out.saved + out.removed > 0) log({ feature: "library", action: "approval-sync", detail: `Database: ${out.saved} icon(s) saved, ${out.removed} removed` });
}

/** Mounted once in the shell: every decision written on 📁 Folders is followed. */
export function useLibraryApprovalSync(): void {
  useEffect(() => onSvgReviewsWritten((recs) => { void followDecisions(recs); }), []);
}
