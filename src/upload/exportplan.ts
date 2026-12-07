// exportplan.ts — the preflight of one "SVG to upload" export run (split out of
// runexport.ts 2026-12-08, RULE 18): the source text and its hash, the NAME the
// package's files will carry, and the stage plan (selective re-export, §4.4).
//
// The name is asked of the disk first (stemfit, 2026-12-08, user: "the folder and
// file exist… after export it says Failed: A requested file or directory could
// not be found at the time an operation was processed"). The first export used
// the upload file name as it was, and one past Windows' path limit could never
// be written — only a rename of an EXISTING package fitted the name. Now every
// run cuts it at a whole word to what the export folder holds, and says so.
// A FIRST export has no folder to ask yet, and a run that commits nothing must
// create nothing: its name is fitted by `fitForCommit`, when the commit makes
// the folder. Until then no file of that name exists to read, so nothing waits.

import { ensureDirPath, fileExistsAt, probePath, readTextAt, type DirHandleLike } from "../lib/fs";
import { verifyEpsDocument } from "../lib/upload/eps";
import { exportDirOf, planStages, stemOf, type StagePlan } from "../lib/upload/export";
import { sha256HexText } from "../lib/upload/hash";
import { metadataFingerprint } from "../lib/upload/meta";
import { settingsFingerprint } from "../lib/upload/settings";
import { fitStemToDir } from "../lib/upload/stemfit";
import { effectiveExportStem } from "../lib/upload/uploadname";
import { metadataOutputsAt } from "./exportmetadata";
import type { ExportRunArgs, ExportRunError } from "./runexport";

export interface PlanFor {
  plan: StagePlan;
  sourceText: string;
  sourceHash: string;
  exportDir: string;
  workName: string;
  /** The name the files carry: `wanted`, or what of it the export folder can hold. */
  stem: string;
  /** The name asked for: the upload file name, else the working name. */
  wanted: string;
  /** No export folder yet: `stem` is still `wanted`, and `fitForCommit` fits it when the commit makes the folder. */
  unfitted: boolean;
  error: ExportRunError | null;
}

/** Icons are not sheets: a pair folder sits at any depth, so even a short working name is asked of the disk. */
const UPLOAD_FIT = { probeWorkName: true, lastResort: "icon" } as const;

export async function planFor(args: ExportRunArgs): Promise<PlanFor> {
  const workName = stemOf(args.row.svgName);
  const wanted = effectiveExportStem(workName, args.uploadName ?? args.record?.uploadName);
  const exportDir = exportDirOf(args.row.dirPath);
  const none: PlanFor = {
    plan: { stages: [], rebuild: { svg: false, jpg: false, eps: false } },
    sourceText: "", sourceHash: "", exportDir, workName, stem: wanted, wanted, unfitted: false, error: null,
  };
  const sourceText = await readTextAt(args.root, args.row.svgPath);
  if (sourceText === null) return { ...none, error: { klass: "preflight", detail: "the source SVG could not be read" } };
  const dir = await probePath(args.root, exportDir);
  const stem = dir === null ? wanted : await fitStemToDir(dir, wanted, workName, UPLOAD_FIT);
  const sourceHash = `sha256:${await sha256HexText(sourceText)}`;
  const plan = planStages(args.record, {
    sourceHash,
    settingsFp: settingsFingerprint(args.settings),
    metadataFp: args.metadata === null ? "" : metadataFingerprint(args.metadata),
    hasMetadata: args.metadata !== null,
    recordMetadataFp: recordMetadataFpOf(args),
    optimize: args.settings.optimizeSvg,
    includeEps: args.settings.includeEps,
    includeSvg: args.settings.includeSvg, includeJpeg: args.settings.includeJpeg,
    epsConverter: args.settings.epsConverter,
    ...(await probeOutputs(args, exportDir, stem)),
  });
  return { ...none, plan, sourceText, sourceHash, stem, unfitted: dir === null };
}

/** Right before the commit: the plan with a name its folder can hold (a first export's folder is made here). */
export async function fitForCommit(root: DirHandleLike, plan: PlanFor): Promise<PlanFor> {
  if (!plan.unfitted) return plan;
  const dir = await ensureDirPath(root, plan.exportDir);
  return { ...plan, unfitted: false, stem: await fitStemToDir(dir, plan.wanted, plan.workName, UPLOAD_FIT) };
}

/** Disk probes only inspect requested files; absent disabled outputs never trigger repairs. */
async function probeOutputs(args: ExportRunArgs, exportDir: string, stem: string) {
  const outputs = {
    svg: args.settings.includeSvg !== false && await fileExistsAt(args.root, `${exportDir}/${stem}.svg`),
    jpg: args.settings.includeJpeg !== false && await fileExistsAt(args.root, `${exportDir}/${stem}.jpg`),
    eps: args.settings.includeEps && await reusableVectorEps(args.root, `${exportDir}/${stem}.eps`),
  };
  const metadataOutputs = await metadataOutputsAt({
    root: args.root, exportDir, stem, metadata: args.metadata,
    recordMetadata: args.record?.metadata ?? null, includeEps: args.settings.includeEps,
    includeSvg: args.settings.includeSvg, includeJpeg: args.settings.includeJpeg,
  });
  return { outputs, metadataOutputs };
}

/** The fingerprint export.json should carry: accepted text, else the saved draft, else "". */
function recordMetadataFpOf(args: ExportRunArgs): string {
  const text = args.metadata ?? args.savedMetadata?.metadata ?? null;
  return text === null ? "" : metadataFingerprint(text);
}

async function reusableVectorEps(root: DirHandleLike, path: string): Promise<boolean> {
  const eps = await readTextAt(root, path);
  return eps !== null && verifyEpsDocument(eps).ok;
}
