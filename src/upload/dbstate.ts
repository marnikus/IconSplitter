// dbstate.ts — are the finished files the database has still what this row would make (2026-12-25,
// docs/current/sor/library-save-to-db.md)? The same questions `staleOf` asks of the export folder's own record: the
// drawing, the settings, the text — and the file name, which the stock sites see.
import type { FilesNow } from "../library/filelinks";
import type { PackageState } from "../library/PackageNote";
import type { SavedPackage } from "../library/packagenotes";
import { madeDamaged } from "../lib/upload/damagedexports";
import { stemOf } from "../lib/upload/export";
import { metadataFingerprint } from "../lib/upload/meta";
import { settingsFingerprint, type UploadSettings } from "../lib/upload/settings";
import { effectiveExportStem, sanitizeUploadName } from "../lib/upload/uploadname";
import type { UploadRow } from "./types";

/** The settings a save to the database uses: always SVG and EPS, whatever the export makes. The JPG tick stays: it says whether one is drawn when needed. */
export const dbSettings = (s: UploadSettings): UploadSettings => ({ ...s, includeSvg: true, includeEps: true });

/** The name the row's files carry now: the one they were given, else the working name exactly as it is (an export records that one as well). */
export function dbStemOf(row: UploadRow, uploadName: string | null): string {
  const work = stemOf(row.source.svgName), given = uploadName ?? row.record?.uploadName ?? null;
  return effectiveExportStem(work, given === work ? null : given);
}

export const sameDrawing = (row: UploadRow, saved: SavedPackage): boolean =>
  saved.source.svgPath === row.source.svgPath && saved.source.version === row.source.version
  && (row.sourceHash === null || saved.source.fingerprint === row.sourceHash);

/** "a-b" and "a_b" are one name (a second export writes it so). The export folder may hold only the beginning of a long one (lib/upload/stemfit.ts); its record says which it made. */
export function sameName(row: UploadRow, saved: SavedPackage, wanted: string): boolean {
  return saved.name === null || sanitizeUploadName(saved.name) === sanitizeUploadName(wanted) || (saved.name === row.record?.uploadName && wanted.startsWith(`${saved.name}_`));
}

/** Files with this settings mark are what these settings make; the database's own are always SVG + EPS, whatever the export would make. */
export const madeWith = (mark: string | null, now: UploadSettings): boolean => mark === settingsFingerprint(now) || mark === settingsFingerprint(dbSettings(now));

/** A row without text loses nothing: what the database has comes back to it (dbtexts.ts). */
function sameText(row: UploadRow, saved: SavedPackage): boolean {
  if (row.meta.metadata === null) return true;
  return saved.metadata !== null && (saved.metadata.state === "accepted") === (row.meta.state === "accepted")
    && saved.metadata.fingerprint === metadataFingerprint(row.meta.metadata);
}

interface RowNow { row: UploadRow; settings: UploadSettings; uploadName: string | null }
export type RowFiles = RowNow & { saved: SavedPackage | null | undefined; files?: FilesNow | null };
/** As if the app saved no change by itself (editedicons.ts `rowDbState` is what the row says). null = the database has not answered: nothing is said. `files` "itself": the app is making them, the first ones of an approved icon or those of a changed one (2027-01-01). */
export function uploadDbState(p: RowFiles): PackageState | null {
  if (p.saved === undefined) return null;
  const itself = p.files === "itself";
  if (p.saved === null) return itself ? "making" : "out";
  return itself ? "follows" : stateOf(p, p.saved);
}
function stateOf({ row, ...p }: RowNow, saved: SavedPackage): PackageState {
  if (madeDamaged(saved.source.fingerprint, saved.at)) return "changed"; // parts of the drawing are missing in them
  if (!sameName(row, saved, dbStemOf(row, p.uploadName)) || !sameDrawing(row, saved) || !sameText(row, saved) || !madeWith(saved.settings, p.settings)) return "changed";
  return saved.eps ? "in" : "no-eps";
}
