// filesupdate.ts — finished files made again from the icon as the database has it now (2026-12-26,
// docs/current/sor/library-file-links.md; user: "update to a newest without losing the badges and other connections").
// Everything comes from the database: the drawing, its version and place from the icon; the settings, the text and the file
// name from the package's own record. It is saved under the id it has, so badges, history and names stay with it. No folder
// is read or written, no text is paid for. Since 2026-12-28 it happens by itself (library/filefollower.ts); ↻ Update is left for
// what was stopped or could not be made.
import type { DirHandleLike } from "../lib/fs";
import { canUpdate, packageRecords } from "../lib/library/filelinks";
import { parseApplied } from "../lib/upload/decorations";
import { parseExportRecord, stemOf, type ExportRecord } from "../lib/upload/export";
import { normalizeSettings, parseOverrides, type UploadSettings } from "../lib/upload/settings";
import { effectiveExportStem } from "../lib/upload/uploadname";
import type { FilesMaker } from "../library/filefollower";
import { openIconsRoot } from "../library/iconroot";
import type { PackageSave } from "../library/packageroot";
import { loadBridgeConfig } from "./configstore";
import { dbPackageOf } from "./dbpackage";
import type { UploadRowSource } from "./discovery";
import { browserConverterDeps } from "./exportargs";
import { draftFromRecord } from "./recorddraft";
import { metaFromRecord } from "./rowmodel";
import type { ExportRunArgs } from "./runexport";

/** The settings exactly as the files were made: read as defaults, the shadow, the badge and the size guide would be switched off (settings.ts). */
const settingsOf = (raw: unknown): UploadSettings => ({ ...normalizeSettings(raw), ...parseApplied(raw) });

/** The record's own text and where it came from: accepted text goes into the files, a draft stays a draft. */
function textOf(record: ExportRecord): Pick<ExportRunArgs, "metadata" | "metadataInfo" | "savedMetadata"> {
  const block = record.metadata, accepted = metaFromRecord(record, false), draft = draftFromRecord(record);
  const none = { metadata: null, metadataInfo: null, savedMetadata: null };
  if (block === null) return none;
  const info = { prompt: block.prompt, response: block.response, provider: block.provider, model: block.model, requestId: block.requestId, usage: block.usage };
  if (accepted.metadata !== null) return { metadata: accepted.metadata, metadataInfo: { ...info, validation: accepted.validation ?? block.validation }, savedMetadata: null };
  if (draft.metadata === null) return none;
  return { metadata: null, metadataInfo: null, savedMetadata: { metadata: draft.metadata, state: draft.state === "generated" ? "generated" : "invalid", info: { ...info, validation: draft.validation ?? block.validation } } };
}

/** The name the files were given; null = they carry the working name. */
const givenName = (record: ExportRecord): string | null => (record.uploadName === record.workName ? null : record.uploadName ?? null);

function argsOf(record: ExportRecord, row: UploadRowSource, run: { root: DirHandleLike; signal: AbortSignal }): ExportRunArgs {
  return {
    root: run.root, row, settings: settingsOf(record.settings.effective), defaults: settingsOf(record.settings.defaults),
    overrides: parseOverrides(record.settings.overrides), ...textOf(record), record: null, uploadName: givenName(record), signal: run.signal,
    deps: { converter: browserConverterDeps() },
  };
}

export interface FilesUpdate { make: (id: string) => Promise<PackageSave>; /** The EPS of one is made by Inkscape: one at a time. */ slow: boolean }

/** Reads what the update of these files needs. Throws with the reason when the database does not answer. */
export async function readFilesUpdate(ids: readonly string[], signal: AbortSignal): Promise<FilesUpdate> {
  const [icons, got] = await Promise.all([openIconsRoot(ids), packageRecords(ids, loadBridgeConfig().url)]);
  if (!icons.ok) throw new Error(icons.reason);
  if (!got.ok) throw new Error(got.reason);
  const records = new Map(Object.entries(got.value.records).map(([id, raw]) => [id, parseExportRecord(raw)]));
  return {
    slow: [...records.values()].some((r) => r !== null && settingsOf(r.settings.effective).epsConverter === "inkscape"),
    make: async (id) => {
      const record = records.get(id) ?? null, row = icons.rows.get(id);
      if (record === null) throw new Error("its export record cannot be read — export the icon again in SVG to upload");
      if (row === undefined) throw new Error("its icon is not in the database");
      const made = await dbPackageOf(argsOf(record, row, { root: icons.root, signal }), effectiveExportStem(stemOf(row.svgName), givenName(record)));
      const now = made.record as ExportRecord;
      if (now.metadata === null) now.metadata = record.metadata; // whatever it held is not lost
      return made;
    },
  };
}

/** The finished files of a single icon follow it by themselves. */
export const iconFiles: FilesMaker = { takes: canUpdate, open: readFilesUpdate };
