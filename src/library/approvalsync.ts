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
import { readTextAt, type DirHandleLike } from "../lib/fs";
import { putIcons, removeIcons, type LibraryIcon } from "../lib/library/client";
import { libraryIconOf } from "../lib/library/importplan";
import { narrowRoot } from "../lib/narrowroot";
import { exportDirOf } from "../lib/upload/export";
import { log } from "../log/logstore";
import { libraryMode } from "../state/librarymode";
import { onSvgReviewsWritten, reviewPlaceOf, type SvgReviewRec } from "../svg/reviewundo";
import { discoverBuilderAssets } from "../svgBuilder/discovery";
import { loadBridgeConfig } from "../upload/configstore";

export interface SyncResult { saved: number; removed: number; notReady: number; failed: string | null }
export interface SyncPlace { root: DirHandleLike; metaPath: string }
export interface SyncIo { placeOf: (rec: SvgReviewRec) => Promise<SyncPlace | null> }

const listeners = new Set<() => void>();
/** Called after the database's icons changed here (the builder in Database mode reloads). */
export function onLibraryChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** The database's content changed some other way (a revert in the history window): the same listeners are told. */
export function announceLibraryChanged(): void {
  for (const fn of [...listeners]) fn();
}

const dirOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

async function docAt(root: DirHandleLike, path: string): Promise<unknown> {
  try { const text = await readTextAt(root, path); return text === null ? null : JSON.parse(text) as unknown; } catch { return null; }
}

/** The approved item's icon as a scan of its own folder finds it; null when it has no usable approved SVG (yet). */
async function iconOf(rec: SvgReviewRec, place: SyncPlace): Promise<LibraryIcon | null> {
  const found = await discoverBuilderAssets(narrowRoot(place.root, dirOf(place.metaPath)));
  const asset = found.assets.find((a) => a.id === rec.id);
  if (asset === undefined) return null;
  const svg = await readTextAt(place.root, asset.svgPath).catch(() => null);
  if (svg === null || svg === "") return null;
  const [pair, exportRecord] = await Promise.all([docAt(place.root, asset.metaPath), docAt(place.root, `${exportDirOf(dirOf(asset.svgPath))}/export.json`)]);
  return libraryIconOf(asset, { svg, root: place.root.name, pair, exportRecord, index: found.index.get(asset.id) ?? null, usage: found.usage.get(asset.id) });
}

async function approvedIcons(recs: readonly SvgReviewRec[], io: SyncIo): Promise<{ icons: LibraryIcon[]; notReady: number }> {
  const icons: LibraryIcon[] = [];
  let notReady = 0;
  for (const rec of recs) {
    const place = await io.placeOf(rec).catch(() => null);
    const icon = place === null ? null : await iconOf(rec, place).catch(() => null);
    if (icon === null) notReady += 1; else icons.push(icon);
  }
  return { icons, notReady };
}

/** Follows the decisions into the database (Database mode only). Answers what happened; never throws. */
export async function syncReviewsToLibrary(recs: readonly SvgReviewRec[], io: SyncIo = { placeOf: reviewPlaceOf }): Promise<SyncResult> {
  const out: SyncResult = { saved: 0, removed: 0, notReady: 0, failed: null };
  if (libraryMode() !== "database" || recs.length === 0) return out;
  const gone = recs.filter((r) => r.review !== "approved").map((r) => r.id);
  const { icons, notReady } = await approvedIcons(recs.filter((r) => r.review === "approved"), io);
  const sent = await send(icons, gone);
  if (sent.saved + sent.removed > 0) for (const fn of [...listeners]) fn();
  return { ...sent, notReady };
}

/** The two requests; the first refusal is the reason (the other request is still tried). */
async function send(icons: readonly LibraryIcon[], gone: readonly string[]): Promise<Omit<SyncResult, "notReady">> {
  const base = loadBridgeConfig().url;
  const put = icons.length === 0 ? null : await putIcons(icons, base);
  const cut = gone.length === 0 ? null : await removeIcons(gone, base);
  const refused = [put, cut].find((answer) => answer !== null && !answer.ok);
  return { saved: put?.ok ? icons.length : 0, removed: cut?.ok ? gone.length : 0, failed: refused !== undefined && refused !== null && !refused.ok ? refused.reason : null };
}

function report(out: SyncResult): void {
  if (out.failed !== null) log({ level: "error", feature: "library", action: "approval-sync-failed", detail: `The database did not follow a decision — ${out.failed}` });
  else if (out.saved + out.removed > 0) log({ feature: "library", action: "approval-sync", detail: `Database: ${out.saved} icon(s) saved, ${out.removed} removed` });
}

/** Mounted once in the shell: every written decision is followed while the app is on Database. */
export function useLibraryApprovalSync(): void {
  useEffect(() => onSvgReviewsWritten((recs) => { void syncReviewsToLibrary(recs).then(report); }), []);
}
