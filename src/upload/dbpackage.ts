// dbpackage.ts — one icon's finished files as the database takes them, made without an export (2026-12-25,
// docs/current/sor/library-save-to-db.md): the export's own stages build the SVG and the EPS from the approved drawing,
// and its own record describes them, but nothing is written into the folder and no JPG is drawn. The record says how big
// the JPG would be, so the Upload tab draws it from the SVG when it is needed (library/packagejpeg.ts).
import { readTextAt } from "../lib/fs";
import { exportDirOf, stemOf, type ExportRecord, type OutputRecord, type StagePlan } from "../lib/upload/export";
import { sha256Hex, sha256HexText } from "../lib/upload/hash";
import type { PackageSave } from "../library/packageroot";
import { b64 } from "../library/packagestore";
import { dbSettings } from "./dbstate";
import type { PlanFor } from "./exportplan";
import { buildArtifacts, jpegTargetOf, StageError, type Artifacts } from "./exportstages";
import { validateArtifacts } from "./exportvalidate";
import { artifactsInvalid, assembleRecord, stageContextOf, type ExportRunArgs } from "./runexport";

/** SVG and EPS from the source; no picture is rendered. */
const PLAN: StagePlan = { stages: ["prepare", "optimize", "embed", "eps"], rebuild: { svg: true, jpg: false, eps: true } };

async function plannedOf(args: ExportRunArgs, stem: string): Promise<PlanFor> {
  const sourceText = await readTextAt(args.root, args.row.svgPath);
  if (sourceText === null) throw new StageError("preflight", "the source SVG could not be read");
  const workName = stemOf(args.row.svgName);
  return { plan: PLAN, sourceText, sourceHash: `sha256:${await sha256HexText(sourceText)}`, exportDir: exportDirOf(args.row.dirPath), workName, stem, wanted: stem, unfitted: false, error: null };
}

const outputOf = async (path: string, bytes: Uint8Array): Promise<OutputRecord> => ({ path, bytes: bytes.length, hash: `sha256:${await sha256Hex(bytes)}` });

/** The record as a commit leaves it, with the JPG only promised: its size is known, its bytes are not. */
async function completed(record: ExportRecord, art: Artifacts, files: { at: string; svg: string; eps: Uint8Array }): Promise<ExportRecord> {
  const settings = record.settings.effective, jpg = settings.includeJpeg !== false && art.prepared?.ok === true;
  if (jpg) record.jpeg = { ...record.jpeg, ...jpegTargetOf(settings, (art.prepared as { fit: { artW: number; artH: number } }).fit) };
  record.outputs = {
    svg: await outputOf(`${files.at}.svg`, new TextEncoder().encode(files.svg)), eps: await outputOf(`${files.at}.eps`, files.eps),
    jpg: jpg ? { path: `${files.at}.jpg`, bytes: 0, hash: "" } : null,
  };
  return Object.assign(record, { stage: "committed", status: "processed", error: null, recovery: "none", timestamps: { ...record.timestamps, committedAt: record.timestamps.preparedAt } });
}

/** `stem` is the name the files carry (dbstate.ts `dbStemOf`). Throws with the reason: an item is saved whole or not at all. */
export async function dbPackageOf(given: ExportRunArgs, stem: string): Promise<PackageSave> {
  const args: ExportRunArgs = { ...given, settings: dbSettings(given.settings), record: null };
  const planned = await plannedOf(args, stem);
  const art = await buildArtifacts(PLAN, stageContextOf(args, planned));
  if (art.epsText === null || art.svgOut === null) throw new StageError("eps", art.epsFailure ?? "the EPS could not be made");
  const validation = validateArtifacts(art, args.metadata);
  if (artifactsInvalid(art, validation)) throw new StageError("validate", validation.errors.join("; "));
  const eps = new TextEncoder().encode(art.epsText);
  const record = await completed(await assembleRecord(args, planned, art), art, { at: `${planned.exportDir}/${planned.stem}`, svg: art.svgOut, eps });
  record.validation = validation;
  return { id: args.row.id, kind: "icon", exportDir: planned.exportDir, stem: planned.stem, record, svg: art.svgOut, epsBase64: b64(eps), sheet: null };
}
