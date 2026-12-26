// rowmodel.ts — the "SVG to upload" list model (design §3.2/§4.2).
// Owns: assembling one UI row per discovered source (reading the pair's
// export.json and hashing the source SVG, so staleness is exact), the metadata
// state a record carries, the stale/status projections, filter + sort, the
// header checkbox state, the counts and dropping checked ids a rescan removed.
// Pure except for the store write and the two file reads.

import { metadataRights } from "../lib/upload/rights";
import { nowReading } from "../lib/diskview";
import { readsAtOnce, type DirHandleLike } from "../lib/fs";
import { mapLimited } from "../lib/limiter";
import { createRowReader, flushSourceHashes, type RowReader } from "./rowreads";
import { embeddedMetadataFp, type ExportRecord } from "../lib/upload/export";
import { losesParts } from "../lib/upload/damagedexports";
import { rowSettings, type AppliedMap } from "../lib/upload/decorations";
import { settingsFingerprint, type SettingsOverrides, type UploadSettings } from "../lib/upload/settings";
import { cleanMetadata, metadataFingerprint, warnIfNameEmpty } from "../lib/upload/meta";
import { getAppState, patchUpload } from "../state/appstore";
import { listTargetsKnown, rememberListTargets } from "../state/listtargets";
import { pruneRowSelection, sameRowSelection } from "../lib/reviewselect";
import { cachedMeta, restoredMeta } from "./metacache";
import { madeWith } from "./dbstate";
import { draftFromRecord, savedMetadataMoved } from "./recorddraft";
import type { UploadRowSource } from "./discovery";
import {
  EMPTY_META,
  type UploadJobStatus, type UploadMetaState, type UploadRow,
} from "./types";

export interface UploadCounts {
  icons: number;
  processed: number;
  partial: number;
  failed: number;
  stale: number;
  accepted: number;
}

/** Everything one assembled row needs beyond the source itself. */
export interface RowInputs {
  record: ExportRecord | null;
  /** sha256 of the source SVG ("sha256:…"), or null when there is no record. */
  sourceHash: string | null;
  meta: UploadMetaState;
  /** The settings this icon exports with (defaults under, overrides on top). */
  effective: UploadSettings;
  /** A run a previous session left unresolved (CP-2) — never silently pending. */
  interruptedJob?: boolean;
}

/** One source + its record + its metadata state → one row (pure). */
export function toRow(source: UploadRowSource, inputs: RowInputs): UploadRow {
  const stale = staleOf({ record: inputs.record, source, effective: inputs.effective, meta: inputs.meta, sourceHash: inputs.sourceHash });
  return {
    source,
    record: inputs.record,
    sourceHash: inputs.sourceHash,
    status: rowStatus({ stale, interrupted: inputs.interruptedJob === true, record: inputs.record }),
    stage: null,
    running: null,
    meta: inputs.meta,
    error: inputs.record?.error ?? "",
    note: noteOfRecord(inputs.record),
    stale,
  };
}

/** The EPS writer's automatic fixes, as the one line the row shows (2026-10-08). */
export function noteOfRecord(record: ExportRecord | null): string {
  const fixes = record?.tools.eps.fixes ?? [];
  return fixes.length === 0 ? "" : `EPS auto-fixed: ${fixes.join("; ")}`;
}

/**
 * Stale beats everything (the user must re-export anyway); an unresolved run
 * shows `interrupted` unless a committed record proves how the run ended
 * (memory wins over a missing record, disk wins over nothing).
 */
function rowStatus(input: { stale: boolean; interrupted: boolean; record: ExportRecord | null }): UploadJobStatus {
  if (input.stale) return "stale";
  const settled = input.record?.status;
  if (!input.interrupted) return settled ?? "discovered";
  const finished = settled === "processed" || settled === "partial" || settled === "failed" || settled === "cancelled";
  return finished ? settled : "interrupted";
}

/** Everything a staleness check compares — one domain object (RULE 16). */
export interface StaleInput {
  record: ExportRecord | null;
  source: UploadRowSource;
  effective: UploadSettings;
  meta: UploadMetaState;
  sourceHash: string | null;
}

/**
 * Stale = a fingerprint moved since the last commit (design §4.2): the source
 * file (exact sha256), the path/version the record names, the effective
 * settings, or the accepted metadata text. Files that lost parts of the
 * drawing (damagedexports.ts, 2026-12-26) are stale whatever they say.
 */
export function staleOf(input: StaleInput): boolean {
  if (input.record === null) return false;
  return sourceMoved(input.record, input.source, input.sourceHash)
    || settingsMoved(input.record, input.effective, input.source.database === true)
    || metadataMoved(input.record, input.meta)
    || losesParts(input.record);
}

/** The record names another file, or the source's content hash moved. */
function sourceMoved(record: ExportRecord, source: UploadRowSource, sourceHash: string | null): boolean {
  if (record.source.svgPath !== source.svgPath || record.source.version !== source.version) return true;
  return sourceHash !== null && record.source.fingerprint !== sourceHash;
}

function settingsMoved(record: ExportRecord, effective: UploadSettings, database: boolean): boolean {
  return database ? !madeWith(record.settings.fingerprint, effective) : record.settings.fingerprint !== settingsFingerprint(effective);
}

/** The accepted text differs from what the record carries (null = none). */
function metadataMoved(record: ExportRecord, meta: UploadMetaState): boolean {
  const acceptedFp = meta.state === "accepted" && meta.metadata !== null ? metadataFingerprint(meta.metadata) : "";
  return embeddedMetadataFp(record) !== acceptedFp || savedMetadataMoved(record, meta);
}

/**
 * The metadata state a committed record carries (empty until generated). The
 * title and description pass `cleanMetadata` on the way in — the fourth gate
 * (stock review, 2026-10-08): a package exported before the one-phrase rule
 * reads back clean, and because that no longer matches the record's stored
 * fingerprint the row reports `stale`, so the next export rewrites the file
 * without a model call.
 */
export function metaFromRecord(record: ExportRecord | null, interrupted: boolean): UploadMetaState {
  if (interrupted) return { ...EMPTY_META, state: "interrupted", detail: "a metadata request was in flight when the app closed — its outcome is unknown; generate again to retry" };
  const block = record?.metadata ?? null;
  const metadata = block === null ? null : cleanMetadata({ title: block.title, description: block.description, tags: [...block.tags], name: block.name, ...metadataRights(block) });
  if (block === null || metadata === null || block.state !== "accepted" || metadata.title === "") return EMPTY_META;
  return {
    state: "accepted",
    metadata,
    validation: warnIfNameEmpty(block.validation, metadata.name),
    usage: block.usage,
    ...(block.response ? { response: block.response } : {}),
    detail: "",
    edited: false,
  };
}

/**
 * "A REQUEST is required": the icon has no metadata text at all. This is the
 * count the global "Generate metadata" button acts on — icon that already has a
 * draft or an accepted answer is never paid for again behind the user's back.
 */
export function needsMetadata(row: UploadRow): boolean {
  return row.meta.metadata === null;
}

/**
 * "The EXPORT cannot carry metadata yet": nothing, or a draft that was never
 * accepted. Wiring the two questions apart is deliberate (2026-10-08): a draft
 * needs no new request, it needs the user's Accept — and an export must never
 * quietly ship a package without the metadata the button promised.
 */
export function needsAccepted(row: UploadRow): boolean {
  return row.meta.state !== "accepted" || row.meta.metadata === null;
}

/** The icons needing a paid request, in the selection's own order. */
export function idsNeedingMetadata(rows: readonly UploadRow[], ids: readonly string[]): string[] {
  const wanted = new Set(ids);
  return rows.filter((row) => wanted.has(row.source.id) && needsMetadata(row)).map((row) => row.source.id);
}

/** The selected icons with existing metadata text, in the list's order. */
export function idsWithMetadata(rows: readonly UploadRow[], ids: readonly string[]): string[] {
  const wanted = new Set(ids);
  return rows
    .filter((row) => wanted.has(row.source.id) && row.meta.metadata !== null)
    .map((row) => row.source.id);
}

/** The icons whose metadata is not exportable yet, in the selection's order. */
export function idsNeedingAccepted(rows: readonly UploadRow[], ids: readonly string[]): string[] {
  const wanted = new Set(ids);
  return rows.filter((row) => wanted.has(row.source.id) && needsAccepted(row)).map((row) => row.source.id);
}

/** Drafts: metadata exists, the user has not accepted it (no request needed). */
export function idsWithDraft(rows: readonly UploadRow[], ids: readonly string[]): string[] {
  const wanted = new Set(ids);
  return rows
    .filter((row) => wanted.has(row.source.id) && row.meta.metadata !== null && row.meta.state !== "accepted")
    .map((row) => row.source.id);
}

/** The visible status: the run in flight wins, then stale, then the record. */
export function statusOf(row: UploadRow): UploadJobStatus {
  if (row.running === "metadata") return "metadata";
  if (row.running === "export") return row.stage ?? "preflight";
  return row.status;
}

/**
 * Reads one pair's export.json and hashes its source SVG, then assembles the
 * row. The record is tolerant (corrupt → null, rebuilt on next export) and the
 * source read is skipped when there is no record — nothing to compare against.
 */
export async function assembleRows(
  root: DirHandleLike, sources: readonly UploadRowSource[],
  opts: {
    defaults: UploadSettings; overrides: Record<string, SettingsOverrides>;
    /** Decorations a global control applied (they are not overrides). */
    applied?: AppliedMap;
    /** Metadata requests a restart left outcome-unknown (the journal). */
    interrupted: ReadonlySet<string>;
    /** Runs a restart left unresolved (the job store, CP-2). */
    interruptedJobs?: ReadonlySet<string>;
  },
): Promise<UploadRow[]> {
  // Parallel rows, shared folder lookups, hashes remembered across restarts (rowreads).
  const from = nowReading(root), reader = createRowReader(from);
  const rows = await mapLimited(sources, readsAtOnce(from, ASSEMBLE_CONCURRENCY), (source) => assembleOne(reader, source, opts));
  flushSourceHashes();
  return rows;
}

/** Rows read at once; the drive answers each read with latency. */
const ASSEMBLE_CONCURRENCY = 16;

async function assembleOne(
  reader: RowReader, source: UploadRowSource,
  opts: {
    defaults: UploadSettings; overrides: Record<string, SettingsOverrides>;
    applied?: AppliedMap;
    interrupted: ReadonlySet<string>; interruptedJobs?: ReadonlySet<string>;
  },
): Promise<UploadRow> {
  const [record, sourceHash] = await Promise.all([reader.record(source.dirPath), reader.sourceHash(source)]);
  return toRow(source, {
    record,
    sourceHash,
    // A sibling pair in the same folder must never confer its acceptance.
    meta: restoredRowMeta(record?.pair.id === source.id ? record : null, sourceHash, opts.interrupted.has(source.id)),
    effective: rowSettings(opts.defaults, source.id, opts.overrides, opts.applied ?? {}),
    interruptedJob: opts.interruptedJobs?.has(source.id) === true,
  });
}

/**
 * What the row opens with: the COMMITTED accepted answer wins; otherwise the
 * accepted-metadata cache answers by source fingerprint (CP-15), so a crash, a
 * reload or a settings change never re-bills the model for artwork that has not
 * changed. `interrupted` still wins over both: an in-flight request's outcome
 * is unknown and must be said out loud (RULE 4).
 */
function restoredRowMeta(record: ExportRecord | null, sourceHash: string | null, interrupted: boolean): UploadMetaState {
  const committed = metaFromRecord(record, interrupted);
  if (interrupted || committed.state !== "empty") return committed;
  // A remembered answer first; else the draft export.json saved (2026-11-13).
  const cached = restoredMeta(cachedMeta(sourceHash));
  return cached.state !== "empty" ? cached : draftFromRecord(record);
}

// --- list filter / sort ---------------------------------------------------------

export function countsOf(rows: readonly UploadRow[]): UploadCounts {
  const counts: UploadCounts = { icons: rows.length, processed: 0, partial: 0, failed: 0, stale: 0, accepted: 0 };
  for (const r of rows) {
    // The row's own status is the authority: a failed run keeps record === null
    // (nothing committed), so keying off record.status would undercount it.
    const status = r.running === null ? r.status : null;
    if (r.stale) counts.stale++;
    else if (status === "processed") counts.processed++;
    else if (status === "partial") counts.partial++;
    else if (status === "failed" || status === "cancelled") counts.failed++;
    if (r.meta.state === "accepted") counts.accepted++;
  }
  return counts;
}

/**
 * A restored check must never point at a pair the rescan removed. A scan that
 * found NOTHING (2026-11-08) knows nothing to remove — an unreadable folder or
 * a permission the page has not been granted yet must not empty the selection
 * the user left behind, or the remembered state dies on the very reload that
 * was supposed to restore it.
 */
export function pruneChecked(rows: readonly UploadRow[]): void {
  const known = new Set(rows.map((r) => r.source.id));
  const firstScan = !listTargetsKnown("upload");
  rememberListTargets("upload", [...known]);
  if (known.size === 0 && firstScan) return; // the restore scan found nothing yet; a LATER empty rescan prunes
  const state = getAppState().upload;
  const before = { checked: state.checked, active: state.activeId, anchor: state.anchorId };
  const after = pruneRowSelection(before, known);
  if (!sameRowSelection(before, after)) patchUpload({ checked: after.checked, activeId: after.active, anchorId: after.anchor });
}
