// filesupdate.ts — finished files made again from the icon as the database has it now (2026-12-26,
// docs/current/sor/library-file-links.md; user: "update to a newest without losing the badges and other connections").
// Everything comes from the database: the drawing, its version and place from the icon; the settings, the text and the file
// name from the package's own record. It is saved under the id it has, so badges, history and names stay with it. No folder
// is read or written, no text is paid for. Since 2026-12-28 it happens by itself (library/filefollower.ts); ↻ Update is left for
// what was stopped or could not be made. Since 2027-01-01 an approved icon without finished files gets its first ones here too
// (user: "if this icon is approved then it should save itself"): what 🗄 Save to DB would make of its row, by the tab's settings
// now, with the text and the name the icon came with.
import { readTextAt, type DirHandleLike } from "../lib/fs";
import { canUpdate, packageRecords } from "../lib/library/filelinks";
import { parseApplied, rowSettings } from "../lib/upload/decorations";
import { parseExportRecord, stemOf, type ExportRecord } from "../lib/upload/export";
import { normalizeSettings, parseOverrides, type UploadSettings } from "../lib/upload/settings";
import { sha256HexText } from "../lib/upload/hash";
import { buildUploadName, effectiveExportStem } from "../lib/upload/uploadname";
import type { FilesMaker } from "../library/filefollower";
import { openIconsRoot } from "../library/iconroot";
import type { PackageSave } from "../library/packageroot";
import { loadBridgeConfig, loadGeminiConfig } from "./configstore";
import { dbPackageOf } from "./dbpackage";
import type { UploadRowSource } from "./discovery";
import { browserConverterDeps, exportArgsOf, type ExportSource } from "./exportargs";
import { cachedMeta, restoredMeta } from "./metacache";
import { loadPrompt } from "./promptstore";
import { draftFromRecord } from "./recorddraft";
import { metaFromRecord } from "./rowmodel";
import type { ExportRunArgs } from "./runexport";
import { loadUploadSettings } from "./settingsstore";
import { getUploadName } from "./uploadnamestore";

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

interface Run { root: DirHandleLike; signal: AbortSignal }

function argsOf(record: ExportRecord, row: UploadRowSource, run: Run): ExportRunArgs {
  return {
    root: run.root, row, settings: settingsOf(record.settings.effective), defaults: settingsOf(record.settings.defaults),
    overrides: parseOverrides(record.settings.overrides), ...textOf(record), record: null, uploadName: givenName(record), signal: run.signal,
    deps: { converter: browserConverterDeps() },
  };
}

/** The tab's settings now, whether it was opened or not. */
const settingsNow = (): ExportSource => ({ m: { ...loadUploadSettings(), prompt: loadPrompt(), gemini: loadGeminiConfig() } });

/** Its first files. The text the app remembers for this very drawing is what its row shows; else the one the icon came with. */
async function firstArgsOf(row: UploadRowSource, came: ExportRecord | null, from: Run & { now: ExportSource }): Promise<ExportRunArgs> {
  const drawing = await readTextAt(from.root, row.svgPath), meta = restoredMeta(cachedMeta(drawing === null ? null : `sha256:${await sha256HexText(drawing)}`));
  const args = exportArgsOf(from.now, { source: row, record: null, meta }, from);
  const made = { ...args, ...(meta.metadata === null && came !== null ? textOf(came) : {}) };
  return { ...made, uploadName: args.uploadName ?? (came === null ? null : givenName(came)) ?? (made.metadata === null ? null : buildUploadName(made.metadata)) }; // its text names it (textname.ts)
}

export interface FilesUpdate { make: (id: string) => Promise<PackageSave>; /** The EPS of one is made by Inkscape: one at a time. */ slow: boolean }

const recordsIn = (raw: Readonly<Record<string, unknown>> = {}): Map<string, ExportRecord | null> => new Map(Object.entries(raw).map(([id, one]) => [id, parseExportRecord(one)]));
const stemFor = (row: UploadRowSource, name: string | null): string => { const work = stemOf(row.svgName); return effectiveExportStem(work, name === work ? null : name); };

/** The name and the look the tab has for it now (editedicons.ts); the text stays the files' own. */
function asNow(args: ExportRunArgs, id: string, { m }: ExportSource): ExportRunArgs {
  return { ...args, settings: rowSettings(m.defaults, id, m.overrides, m.applied), defaults: m.defaults, overrides: m.overrides[id] ?? {}, uploadName: getUploadName(id) ?? args.uploadName };
}

async function madeAgain(record: ExportRecord | null, row: UploadRowSource, run: Run & { edited: ExportSource | null }): Promise<PackageSave> {
  if (record === null) throw new Error("its export record cannot be read — export the icon again in SVG to upload");
  const own = argsOf(record, row, run), args = run.edited === null ? own : asNow(own, row.id, run.edited);
  const made = await dbPackageOf(args, stemFor(row, args.uploadName ?? null)), now = made.record as ExportRecord;
  if (now.metadata === null) now.metadata = record.metadata; // whatever it held is not lost
  return made;
}

/** Reads what these files are made from. Throws with the reason when the database does not answer. `edited`: the user gave them another name or look. */
export async function readFilesUpdate(ids: readonly string[], signal: AbortSignal, edited = false): Promise<FilesUpdate> {
  const [icons, got] = await Promise.all([openIconsRoot(ids), packageRecords(ids, loadBridgeConfig().url)]);
  if (!icons.ok) throw new Error(icons.reason);
  if (!got.ok) throw new Error(got.reason);
  const records = recordsIn(got.value.records), came = recordsIn(got.value.came), run = { root: icons.root, signal, now: settingsNow() };
  const settings = [run.now.m.defaults, ...[...records.values()].flatMap((r) => (r === null ? [] : [settingsOf(r.settings.effective)]))];
  return {
    slow: settings.some((s) => s.epsConverter === "inkscape"),
    make: async (id) => {
      const row = icons.rows.get(id), record = records.get(id);
      if (row === undefined) throw new Error("its icon is not in the database");
      if (record !== undefined) return madeAgain(record, row, { ...run, edited: edited ? run.now : null });
      const args = await firstArgsOf(row, came.get(id) ?? null, run);
      return dbPackageOf(args, stemFor(row, args.uploadName ?? null));
    },
  };
}

/** The finished files of a single icon are made and follow it by themselves. */
export const iconFiles: FilesMaker = { takes: canUpdate, open: (ids, signal) => readFilesUpdate(ids, signal) };
