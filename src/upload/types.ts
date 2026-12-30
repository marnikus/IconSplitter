import type { StateSort } from "../lib/statesort";
// types.ts — the "SVG to upload" tab's shared shapes (design §3.2/§4.2).
// Kept in one file so the model, the row model, the actions and the UI all
// speak the same language without importing each other.

import type { ExportRecord, ExportStage, ExportStatus } from "../lib/upload/export";
import type { IconMetadata, MetadataValidation } from "../lib/upload/meta";
import type { SentPreview } from "../lib/upload/sentpreview";
import type { GeminiUsage } from "../lib/upload/gemini";
import type { BadgeFilter } from "../lib/upload/rowbadge";
import type { Multi } from "../lib/multifilter";
import { ANY_CREATED, type CreatedRange } from "../lib/createdrange";
import type { CreatedSort } from "../lib/createdtime";
import type { ScanSeq } from "../lib/scanseq";
import type { MetadataJournal } from "./journal";
import type { UploadRowSource } from "./discovery";
import type { UploadCtx } from "./actions";

export type { BadgeFilter };

/** One toast line (mirrors svg/statemodel's Toast). */
export interface Toast {
  msg: string;
  err?: boolean;
}

/**
 * The job's visible status: a pipeline stage while a run is in flight, a
 * terminal record status after, `stale` when fingerprints moved since the last
 * commit, `interrupted` for a metadata request a restart left outcome-unknown.
 */
export type UploadJobStatus = ExportStage | ExportStatus;

/** The metadata half of a row — three independent flags live here (design §4.2). */
export type MetadataState = "empty" | "pending" | "generated" | "invalid" | "accepted" | "interrupted";

export interface UploadMetaState {
  state: MetadataState;
  /** The current editable text; null while empty (the fields start empty). */
  metadata: IconMetadata | null;
  /** The last validation, shown under the fields when the answer was invalid. */
  validation: MetadataValidation | null;
  /** The last request's usage (Gemini reports tokens, never a cost). */
  usage: GeminiUsage;
  /** The provider's last full answer, verbatim (never the user's edits); written to export.json. */
  response?: string;
  /** The safe, redacted cause of the last failure ("" when none). */
  detail: string;
  /** True once the user edited the generated text (accept re-validates). */
  edited: boolean;
}

/** The last answer from the provider's own model list (CP-8). */
export interface ModelCheck {
  state: "idle" | "checking" | "found" | "missing" | "failed";
  detail: string;
}

export const IDLE_MODEL_CHECK: ModelCheck = { state: "idle", detail: "" };

export const EMPTY_META: UploadMetaState = {
  state: "empty", metadata: null, validation: null,
  usage: { input: null, output: null, total: null }, detail: "", edited: false,
};

/** One list row: the approved source plus everything known about its package. */
export interface UploadRow {
  source: UploadRowSource;
  /** The parsed export.json (null = none or corrupt — rebuilt on next export). */
  record: ExportRecord | null;
  /** sha256 of the source SVG at assembly (null = no record, nothing to compare). */
  sourceHash: string | null;
  status: UploadJobStatus;
  /** The stage label while an export run is in flight, else null. */
  stage: ExportStage | null;
  /** Which run owns the row right now, else null. */
  running: "metadata" | "export" | null;
  meta: UploadMetaState;
  /** The safe, redacted cause of the last export failure ("" when none). */
  error: string;
  /** What the last export adjusted on its own, e.g. the EPS writer's fixes ("" when nothing). */
  note: string;
  /** Fingerprints moved since the last commit — shown until re-export. */
  stale: boolean;
}

// --- list filter / sort (rowmodel) ------------------------------------------

/** "changed" (2026-12-30): not a package status — its database note says ↻ Changed (upload/dbchanged.ts). */
export type UploadStatusFilter = "all" | "processed" | "partial" | "failed" | "cancelled" | "stale" | "not-exported" | "changed";
export type UploadMetaFilter = "all" | "empty" | "pending" | "generated" | "invalid" | "accepted" | "interrupted";
export type UploadSort = StateSort | "name" | "status" | "metadata" | CreatedSort;

export interface UploadListFilter {
  /** One value, several, or all — lib/multifilter. */
  status: Multi<UploadStatusFilter>;
  metadata: Multi<UploadMetaFilter>;
  search: string;
  /** Catalog ids, or all / none / any (I-79) — one or several. */
  badge: Multi<BadgeFilter>;
  /** Which styles are listed (2026-11-30): "base" = Line stroke, or a registered style's name — one, several (combined) or all. */
  style: Multi<string>;
  /** On 🗄 Database: the folders the icons were taken from (lib/folderlabel). */
  fromFolder: Multi<string>;
  /** The days its SVG was created on (2026-12-29, lib/createdrange); both open = any. */
  created: CreatedRange;
}

export const ALL_UPLOAD_FILTER: UploadListFilter = { status: "all", metadata: "all", search: "", badge: "all", style: "all", fromFolder: "all", created: ANY_CREATED };

/** The row fields a filter or sort may look at. */
export interface UploadListRow {
  id: string;
  name: string;
  relPath: string;
  status: UploadStatusFilter;
  metadata: UploadMetaFilter;
  approvedValid: number;
  badges: string[];
  /** The label of the folder it was taken from; absent on Folders. */
  folder?: string;
  /** When its SVG was created (the source's `createdAt`, lib/createdtime); null = not known. */
  createdAt?: number | null;
  /** Its database note says ↻ Changed (the Package filter's "Changed", upload/dbchanged.ts); absent = not known. */
  dbChanged?: boolean;
}

// --- dialogs ------------------------------------------------------------------

export type MetaDialogMode = "generate" | "regenerate";

export type UploadDialog =
  | { kind: "settings"; id: string | null } // null = the global defaults
  | { kind: "rowBadges" }
  /**
   * The exact request preview, before any paid send, with the images it carries.
   * `thenExport` names the selection "Export selected" must export once the
   * answers land (empty for metadata-only actions).
   */
  | { kind: "meta"; mode: MetaDialogMode; ids: string[]; previews: SentPreview[]; preparing: boolean; thenExport: string[] };

/** The metadata confirmation, narrowed (its own module renders it). */
export type MetaDialog = Extract<UploadDialog, { kind: "meta" }>;

/** A mutable mirror of the context, so async loops read live state (RULE 24). */
export type Latest = { current: UploadCtx };

// --- mutable internals shared by the hook and the actions ----------------------

export interface UploadRefs {
  root: { current: unknown };
  key: { current: string | null };
  abortMeta: { current: AbortController | null };
  abortExport: { current: AbortController | null };
  journal: { current: MetadataJournal };
  /** The key of the committed snapshot: an unchanged scan commits nothing. */
  scanKey: { current: string | null };
  /** Which scan may commit — mutated in place by the scan (see lib/scanseq). */
  seq: ScanSeq;
}
