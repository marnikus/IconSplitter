import { startCompletionSound } from "../ui/completionSound";
import { hasJobs } from "./jobstate";
// scan.ts — scanning the picked root for the Generate SVG tab (prompt §1).
// Owns: restoring the remembered root handle, recursive approved-source
// discovery, loading every pair file, and committing ONE complete snapshot.
// The whole snapshot is built before any state is touched, an unchanged
// snapshot commits nothing, only the newest scan may commit, and the cache
// write can no longer half-commit a scan (design D6/D7).

import { libraryMode } from "../state/librarymode";
import { retryCapture } from "../ui/rootcapture";
import { log } from "../log/logstore";
import { jobDone } from "../perf/pagework";
import { readsAtOnce, type DirHandleLike } from "../lib/fs";
import { beginScan, isCurrent } from "../lib/scanseq";
import { inFolder } from "../state/folderscan";
import { bootTabRoot, rememberTabRoot, rescanTabRoot } from "../state/tabroot";
import { discoverApprovedSources, type Discovery, type SvgSource } from "./sources";
import { auditText, exclusionSummary } from "./sourcelist";
import { scanKey } from "./scankey";
import { setScannedStamps } from "./svgstamps";
import { metaPathFor } from "../lib/pairmeta";
import { STYLE_ID_SEP, styleRowId } from "../lib/svgstyles";
import { clearDecisionsSinceScan } from "../selection/offline";
import { rowsForAllStyles, styledRows, styleMetaPathAt, stylePrefs } from "./styles";
import { adoptDiskStyles } from "./diskstyles";

import { saveSourceIndex, type IndexEntry } from "../state/sourceindex";
import { listFromDatabase } from "./databaselist";
import { pruneChecked, toRow } from "./rowmodel";
import type { PairMeta } from "../lib/pairmeta";
import { loadMetaAt } from "../selection/pairstore";
import type { SvgRefs, SvgRow } from "./types";

/** The setters a scan writes through: whole-array rows are correct here,
 *  because a rescan replaces every row at once. */
export interface ScanSetters {
  setRootName: (name: string) => void;
  setRows: (rows: SvgRow[]) => void;
  setDiscovery: (d: Discovery | null) => void;
  setBusy: (b: string | null) => void;
  /** Called once per scan: every row re-reads the SVG it previews. */
  setRootToken: () => void;
  say: (msg: string, err?: boolean) => void;
}

export interface BootArgs {
  setRootName: (name: string) => void;
  loadAll: () => void;
  refreshKey: () => void;
  say?: (msg: string, err?: boolean) => void;
}

/** Scans the root, loads every pair file and commits one complete snapshot. */
export async function scanSources(refs: SvgRefs, s: ScanSetters, audible = false): Promise<void> {
  if (hasJobs(refs)) return s.say("Finish or stop active processes before rescanning", true);
  if (libraryMode() === "database") return listFromDatabase(refs, s, audible); // no folder is read there (2026-12-28)
  const root = refs.root.current as DirHandleLike | null;
  if (!root) return;
  const finish = audible ? startCompletionSound() : () => undefined;
  // never awaited (2026-11-26): the helper's path search may take long — the scan must not wait for it
  void retryCapture(root).then((captured) => { if (captured !== null) s.say(captured); }).catch(() => undefined);
  const ticket = beginScan(refs.seq.current), began = performance.now();
  refs.seq.current = ticket.seq;
  s.setBusy("Scanning approved sources…");
  try {
    const found = await inFolder(root, readSources);
    const loaded = loadRows(found);
    if (!scanMayCommit(refs, ticket.id)) return; // a newer scan took over
    setScannedStamps(root, found.fileIndex); // also when nothing else changed: an SVG edited in another program
    const key = scanKey(root.name, found, loaded.rows);
    if (key === refs.scanKey.current) return; // same folder, same snapshot: nothing to do
    commit({ refs, setters: s, discovery: found, loaded, key });
    logScan(found, began);
    reportScan(found, s.say);
  } catch {
    reportScanFailure(refs, s, ticket.id);
  } finally {
    if (isCurrent(refs.seq.current, ticket.id)) s.setBusy(null);
    finish(!scanMayCommit(refs, ticket.id));
  }
}

/** Everything a scan reads from the disk, in one go (state/folderscan: through the helper when it can). */
async function readSources(from: DirHandleLike): Promise<Discovery> {
  const found = await discoverApprovedSources(from);
  adoptDiskStyles(found.metas, found.sources.length); // the style list is the folders' (2026-11-30)
  const styles = stylePrefs().styles;
  if (styles.length > 0) await loadStyleMetas(from, found, styles);
  return found;
}

/** Report only the current scan's failure, never a stale scan's error toast. */
function reportScanFailure(refs: SvgRefs, setters: ScanSetters, ticket: number): void {
  if (!isCurrent(refs.seq.current, ticket)) return;
  log({ level: "error", feature: "svg", action: "scan-failed", detail: "the scan failed — the folder may be unreadable" });
  setters.say("Rescan failed — the folder may be unreadable", true);
}

/** A superseded scan or one overtaken by provider work may neither commit nor cue. */
function scanMayCommit(refs: SvgRefs, ticket: number): boolean {
  return isCurrent(refs.seq.current, ticket) && !hasJobs(refs);
}

interface LoadedRows {
  rows: SvgRow[];
  metas: [string, PairMeta | null][];
}

/** Load existing `_<style>` pair files for all registered styles so style rows
    survive app restarts — the FOLDER names the pair file (2026-11-17: one
    guessed `<stem>_<style>.png` missed every style whose image carries a
    version, so a restart lost the style rows until re-registered). */
async function loadStyleMetas(root: DirHandleLike, found: Discovery, styles: readonly string[]): Promise<void> {
  const plans = found.sources.flatMap((source) => styles.map((style) => ({ source, style })));
  const CONCURRENCY = readsAtOnce(root, 16);
  let next = 0;
  const worker = async () => {
    while (next < plans.length) {
      const { source, style } = plans[next++];
      const path = await styleMetaPathAt(root, source.dirPath, source.stem, style);
      if (path === null) continue;
      const res = await loadMetaAt(root, path).catch(() => null);
      if (res?.meta && res.meta.id === styleRowId(source.id, style)) found.metas.set(res.meta.id, res.meta);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, plans.length) }, worker));
}

/**
 * Rows from the records discovery ALREADY read: one pass over the pair files
 * serves both, so a scan reads each file once and can never show a row whose
 * record it did not see (I-41).
 */
function loadRows(found: Discovery): LoadedRows {
  const metas: [string, PairMeta | null][] = [];
  const rows = found.sources.map((source) => {
    const meta = found.metas.get(source.id) ?? null;
    metas.push([source.id, meta]);
    return toRow(source, meta, found.corruptFiles.includes(metaPathOf(source)));
  });
  // the image style picked in the pinned bar (2026-11-16): rows that have it show it, with their style pair files
  const prefs = stylePrefs();
  const metaOf = (id: string) => found.metas.get(id);
  const styled = prefs.showAll
    ? rowsForAllStyles(found, metaOf, prefs.styles)
    : styledRows(rows, metaOf, prefs.active);
  for (const [id, meta] of found.metas) metas.push([id, meta]);
  for (const r of styled) if (r.source.id.includes(STYLE_ID_SEP)) metas.push([r.source.id, r.meta]);
  return { rows: styled, metas };
}

/** Everything one commit needs, so the commit stays one parameter (RULE 16). */
interface Commit {
  refs: SvgRefs;
  setters: ScanSetters;
  discovery: Discovery;
  loaded: LoadedRows;
  key: string;
}

/** The single commit: state first, then the cache that must never fail a scan. */
function commit(c: Commit): void {
  clearDecisionsSinceScan(); // the records below were just read from the files (2026-11-17)
  for (const [id, meta] of c.loaded.metas) c.refs.metas.set(id, meta);
  c.setters.setRows(c.loaded.rows);
  c.setters.setDiscovery(c.discovery);
  c.setters.setRootToken();
  c.refs.scanKey.current = c.key;
  pruneChecked(c.loaded.rows);
  saveIndex(c.discovery.sources);
}

function saveIndex(sources: SvgSource[]): void {
  try {
    saveSourceIndex(sources.map(toIndexEntry));
  } catch {
    // the index is a cache: its failure is not a scan failure
  }
}

/** What a scan found, so an empty or partial list is never a mystery (§3). */
function logScan(found: Discovery, began: number): void {
  jobDone("Open a folder", found.sources.length, performance.now() - began); // its time for 100 icons (docs/current/sor/performance.md)
  log({
    feature: "svg", action: "scan", detail: auditText(found.audit),
    data: {
      eligible: found.sources.length, problems: found.problems.length,
      excluded: found.excluded.length, unreadable: found.unreadable.length,
      corruptDecisions: found.corruptDecisions, ...found.audit,
    },
  });
}

/** The user message and the log entry share one wording (RULE 10). */
function reportScan(found: Discovery, say: (m: string, e?: boolean) => void): void {
  for (const warning of scanWarnings(found)) {
    say(warning, true);
    log({ level: "warn", feature: "svg", action: "scan-warning", detail: warning });
  }
}

function scanWarnings(found: Discovery): string[] {
  return [
    ...(found.corruptDecisions ? ["review-decisions.json is corrupt — kept the previous decisions in memory"] : []),
    ...(found.excluded.length > 0 ? [`${found.excluded.length} approved source(s) are not listed — ${exclusionSummary(found.excluded)}; the audit names every count`] : []),
    ...(found.problems.length > 0 ? [`${found.problems.length} listed source(s) need attention — the reason is on the row`] : []),
    ...(found.unreadable.length > 0 ? [`${found.unreadable.length} file(s) could not be read and are marked unreadable`] : []),
  ];
}

/** Restores the remembered root — the start every folder tab shares (state/tabroot). `again`: back from 🗄 Database. */
export async function bootSources(refs: SvgRefs, s: BootArgs, again = false): Promise<void> {
  const got = await bootTabRoot("svg", {
    // the folder shows at once, even if its path lookup fails or the browser still wants a click (2026-11-26)
    show: (h) => { refs.root.current = h; s.setRootName(h.name); },
    scan: () => { s.refreshKey(); s.loadAll(); },
    say: s.say,
  }, again);
  if (got?.access === "locked") s.refreshKey(); // the stored key loads either way — after the path lookup, as before
}

/** Rescan is a click: the one moment the browser may be asked to re-open a restored folder (2026-11-26). */
export async function rescanByClick(refs: SvgRefs, s: ScanSetters): Promise<void> {
  if (libraryMode() === "database") return scanSources(refs, s, true);
  await rescanTabRoot(refs.root.current as DirHandleLike | null, s.say, () => scanSources(refs, s, true));
}

/** Remembers the folder the user picked for this tab. */
export const rememberRoot = (handle: DirHandleLike): Promise<boolean> => rememberTabRoot("svg", handle);

function toIndexEntry(source: SvgSource): IndexEntry {
  return { id: source.id, relPath: source.relPath, name: source.name, fingerprint: source.fingerprint };
}

/** The pair file a listed source owns — what a corrupt file is reported against. */
function metaPathOf(source: SvgSource): string {
  return metaPathFor({
    pairId: source.id, base: source.base, suffix: source.suffix, relDir: source.dirPath,
    source: null, ai: { relPath: source.relPath, size: 0, mtime: 0, error: null }, created: 0, generated: null,
  });
}
