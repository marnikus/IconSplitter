// docmarks.ts — the upload records: the three stores whose copies are JOINED, never one over the other
// (docsync.ts), and what a browser last sent of them to which database — a short fingerprint per store
// (2026-12-22). Apart from docsync.ts because the start needs it before any store may load (state/dbmove.ts).
import { fnv1a32 } from "../lib/pairing";

export const DOC_SYNC_KEY = "iconSplitter.library.docSync.v1";
export const JOINED_KEYS: readonly string[] = ["iconSplitter.stockUpload.batches.v1", "iconSplitter.stockUpload.history.v1", "iconSplitter.stockUpload.factories.v1"];

export const markOf = (text: string): string => `${text.length}:${fnv1a32(text).toString(16)}`;

/** The kept fingerprints from their saved text; a damaged text is none. */
export function parseMarks(text: string | null): Record<string, string> {
  try { const raw: unknown = JSON.parse(text ?? "{}"); return raw !== null && typeof raw === "object" ? raw as Record<string, string> : {}; } catch { return {}; }
}

/** `database` "" = an older helper that does not say which one it is. */
export const markKey = (key: string, database: string): string => (database === "" ? key : `${key}|${database}`);
