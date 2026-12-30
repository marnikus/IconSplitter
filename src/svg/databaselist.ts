// databaselist.ts — Generate SVG's list on 🗄 Database (2026-12-28, docs/current/sor/svg-from-database.md; user: "in DB mode it
// does not use any folder any more. It uses folders only in folders mode"). The rows are the database's icons
// (library/svgroot.ts); no folder is looked up. Icons that change anywhere in the app are read again by themselves; one
// that is taken out stays as Declined until the next reading.
import { useEffect } from "react";
import type { DirHandleLike } from "../lib/fs";
import { withReview, type PairMeta } from "../lib/pairmeta";
import { beginScan, isCurrent } from "../lib/scanseq";
import { onLibraryChanged, type LibraryNews } from "../library/news";
import { isPackageRoot, PACKAGE_ROOT_NAME } from "../library/packageroot";
import { databaseFiles, databaseRoot, readDatabaseIcons, type DatabaseIcons } from "../library/svgroot";
import { log } from "../log/logstore";
import { startCompletionSound } from "../ui/completionSound";
import { baseRowId } from "../lib/svgstyles";
import { pruneChecked, toRow } from "./rowmodel";
import type { ScanSetters } from "./scan";
import type { Discovery, SvgSource } from "./sources";
import { baseFaceOf } from "./styles";
import { setScannedStamps } from "./svgstamps";
import type { SvgRefs, SvgRow } from "./types";

/** The list on the screen is the database's. */
export const showsDatabase = (refs: Pick<SvgRefs, "root">): boolean => isPackageRoot(refs.root.current as DirHandleLike | null);
const UNAVAILABLE = "Database not available";

const EMPTY: DatabaseIcons = { sources: [], metas: new Map(), stamp: "" };

/** What a folder scan would have said about these icons. */
function discoveryOf(sources: SvgSource[], metas: DatabaseIcons["metas"]): Discovery {
  const n = sources.length;
  return {
    sources, metas, problems: [], excluded: [], unreadable: [], corruptFiles: [], corruptDecisions: false, fileIndex: new Map(databaseFiles()),
    audit: { files: n, aiSources: 0, references: 0, missing: 0, duplicates: 0, rows: n },
  };
}

type MetaOf = (id: string) => PairMeta | null | undefined;
/** A style row with its Base · Stroke preview: the base icon's AI source, or the base picture kept with a style whose base is not here. */
function faced(row: SvgRow, metaOf: MetaOf): SvgRow {
  const face = baseFaceOf(row.source.id, metaOf) || row.source.basePath;
  return face === undefined || face === row.baseAiPath ? row : { ...row, baseAiPath: face };
}
const rowsOf = (found: DatabaseIcons, metaOf: MetaOf): SvgRow[] => found.sources.map((s) => faced(toRow(s, found.metas.get(s.id) ?? null, false), metaOf));

function show(refs: SvgRefs, s: ScanSetters, found: DatabaseIcons): void {
  const rows = rowsOf(found, (id) => found.metas.get(id));
  refs.metas.clear();
  for (const [id, meta] of found.metas) refs.metas.set(id, meta);
  refs.scanKey.current = found.stamp;
  s.setRows(rows);
  s.setDiscovery(discoveryOf(found.sources, found.metas));
  s.setRootToken();
  if (rows.length > 0) pruneChecked(rows);
}

/** Reads the whole list; a database that does not answer leaves an empty one and its reason. */
export async function listFromDatabase(refs: SvgRefs, s: ScanSetters, audible = false): Promise<void> {
  const finish = audible ? startCompletionSound() : () => undefined, ticket = beginScan(refs.seq.current), current = () => isCurrent(refs.seq.current, ticket.id);
  refs.seq.current = ticket.seq;
  if (!showsDatabase(refs)) { refs.root.current = databaseRoot(); refs.scanKey.current = null; s.setRootName(PACKAGE_ROOT_NAME); }
  s.setBusy("Reading the database…");
  const got = await readDatabaseIcons(undefined, current);
  if (!current()) return finish(true);
  s.setBusy(null);
  finish(!got.ok);
  if (!got.ok) { show(refs, s, EMPTY); s.say(`${UNAVAILABLE} — ${got.reason}`, true); return; }
  setScannedStamps(databaseRoot(), databaseFiles());
  if (got.found.stamp !== refs.scanKey.current) show(refs, s, got.found);
  if (audible) s.say(`${got.found.sources.length.toLocaleString("en-US")} icons read from the database`);
  log({ feature: "svg", action: "database-list", detail: `${got.found.sources.length} icons listed from the database` });
}

/** The rows with these icons as the database has them now: changed ones exchanged (and the base preview of their styles), new ones added, those that are away marked declined. */
function withNews(rows: readonly SvgRow[], now: ReadonlyMap<string, SvgRow>, away: ReadonlySet<string>, refs: SvgRefs): SvgRow[] {
  const listed = new Set(rows.map((r) => r.source.id)), metaOf = (id: string) => refs.metas.get(id);
  const next = rows.map((r) => {
    const id = r.source.id;
    if (!away.has(id) || r.review !== "approved" || r.meta === null) return now.get(id) ?? (now.has(baseRowId(id)) ? faced(r, metaOf) : r);
    const meta = withReview(refs.metas.get(id) ?? r.meta, "declined");
    refs.metas.set(id, meta);
    return toRow(r.source, meta, false);
  });
  return [...next, ...[...now.values()].filter((r) => !listed.has(r.source.id))];
}

type Shown = Pick<ScanSetters, "say"> & { refs: SvgRefs; setRowsFn: (fn: (rows: SvgRow[]) => SvgRow[]) => void };

/** These icons are read again, the others stay as they are. */
export async function renewFromDatabase(c: Shown, ids: readonly string[]): Promise<void> {
  if (ids.length === 0 || !showsDatabase(c.refs)) return;
  const got = await readDatabaseIcons(ids, () => showsDatabase(c.refs));
  if (!showsDatabase(c.refs)) return;
  if (!got.ok) return c.say(`${UNAVAILABLE} — ${got.reason}`, true);
  setScannedStamps(databaseRoot(), databaseFiles());
  for (const [id, meta] of got.found.metas) c.refs.metas.set(id, meta);
  c.refs.scanKey.current = null; // the next whole reading says what holds
  const now = new Map(rowsOf(got.found, (id) => c.refs.metas.get(id)).map((r) => [r.source.id, r])), away = new Set(ids.filter((id) => !now.has(id)));
  c.setRowsFn((rows) => withNews(rows, now, away, c.refs));
}

/** News that come together (many icons approved) are one question. */
const PAUSE_MS = 300;

/** The list follows the database, also while another tab is shown. `loadAll` reads it whole. */
export function useDatabaseNews(c: Shown & { loadAll: () => void }): void {
  const { refs, setRowsFn, say, loadAll } = c;
  useEffect(() => {
    let due: Set<string> | "all" = new Set(), timer: ReturnType<typeof setTimeout> | null = null;
    const work = () => {
      const now = due;
      timer = null; due = new Set();
      if (showsDatabase(refs)) { if (now === "all") loadAll(); else void renewFromDatabase({ refs, setRowsFn, say }, [...now]); }
    };
    const hear = (news: LibraryNews) => {
      if (!showsDatabase(refs)) return;
      if (news === "all" || due === "all") due = "all"; else for (const id of [...news.saved, ...news.removed]) due.add(id);
      timer ??= setTimeout(work, PAUSE_MS);
    };
    const off = onLibraryChanged(hear);
    return () => { off(); if (timer !== null) clearTimeout(timer); };
  }, [refs, setRowsFn, say, loadAll]);
}
