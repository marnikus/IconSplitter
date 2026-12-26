// damagedexports.ts — finished files that lost parts of the drawing (2026-12-26, docs/current/sor/upload-path-reading.md).
// Until the path reader was fixed, a drawing whose arcs have joined flags (`0 01165`) was exported with most of it gone,
// and its record looks like any other: same drawing, same settings, "processed". All 3,416 records on the user's disk were
// compared with their drawings; these 16 are the ones, by the first letters of the drawing's sha256. Files made of one of
// them before the fix are damaged: an export makes them again, SVG to upload calls them Stale, the database's copy is not
// "In DB", and no stock gets them. Made again they are like all others. Pure.
import type { ExportRecord } from "./export";

/** The fix's own time (commit 6c4c810a); nothing was exported between it and the page that has it. */
const FIXED_AT = "2026-12-26T13:03:35Z";
const HASH = "sha256:";

export const DAMAGED_DRAWINGS: ReadonlySet<string> = new Set([
  "b2a295ee70c0d0aa", "dcf71e5418077e07", "d3dc3f2f6e574241", "bf02466bfda14157", "015d68534e498fcc", "b03de363a6787792",
  "a86ae3e2d55e8ce2", "271eda1cad7503ed", "c156c5f44648d1de", "c682fe08d285f9a2", "e399784843bd6024", "99f99a670ebb079b",
  "d0196fa75c7bd18d", "d450bb8406fda3fb", "dfb6a69d645418f6", "12d92c9b8a45f625",
]);

/** `fingerprint`: the drawing the files were made of; `at`: when. No time = never finished since, so it counts as old. */
export function madeDamaged(fingerprint: unknown, at: string | null | undefined): boolean {
  if (typeof fingerprint !== "string" || !fingerprint.startsWith(HASH)) return false;
  return DAMAGED_DRAWINGS.has(fingerprint.slice(HASH.length, HASH.length + 16)) && (at ?? "") < FIXED_AT;
}

/** The record is read from a file, so nothing of it is taken for granted (RULE 13). */
export const losesParts = (record: Pick<ExportRecord, "source" | "timestamps"> | null): boolean =>
  record !== null && madeDamaged(record.source?.fingerprint, record.timestamps?.committedAt);
