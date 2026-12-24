// registerexisting.ts — take the SVGs that are ALREADY in the folder into the pair's
// history (Generate SVG tab, user request 2026-11-01).
//
// The tab lists what its own runs wrote, because that is what the pair file holds.
// An SVG made earlier, by another tool or by hand, sat beside the AI image and stayed
// invisible: the row said "not generated" and the file had to be regenerated or
// copied out. This action reads the folder once, adds every matching file as the
// version its NAME says (<stem>.svg → v1, <stem>_v3.svg → v3, a copy → the next free
// number), validates the document through the same gate a generated one passes, and
// writes the pair's own file — so afterwards the row is exactly the row a generation
// leaves: versions in order, the newest one shown and accepted.
//
// Honest edges: a file that is unreadable or does not validate is counted and said
// out loud, never recorded as a version; a pair whose record cannot be read is left
// alone; a busy source is refused; nothing on disk is ever renamed or deleted.
// The record follows the folder (2026-12-03, user): a recorded SVG version whose
// file is no longer there is taken out of the pair file (lib/svgimport planMissing).
// The pass itself — lease, bar, many folders at once, one redraw — is registerpass.ts.

import { useCallback, useRef } from "react";
import { withReview, withVersion, type PairMeta } from "../lib/pairmeta";
import { withPreferred } from "../lib/pairpreferred";
import { parseSvg, validateSvg } from "../lib/svgvalidate";
import { countIcons } from "../lib/svgicons";
import type { SvgVersion } from "../lib/svgmodel";
import { importSummary, newestReadable, planImport, planMissing, planRepairs, withoutGone, type ImportTally, type RepairFile } from "../lib/svgimport";
import { log } from "../log/logstore";
import { metaForSource } from "./sources";
import { readSvgFile } from "./svgfiles";
import { namingOf, type RegisterCtx } from "./registernames";
import { runRegisterPass, savePair, type RegisterPass } from "./registerpass";
import type { SvgRow } from "./types";
import type { Slice } from "./actions";

export type { RegisterCtx } from "./registernames";

/** One file the plan picked, with the version number it becomes. */
type ExistingFile = { name: string; version: number };

/** What one folder contributed, so the caller can report it honestly. */
interface FolderOutcome {
  registered: number;
  skipped: number;
  shown: number | null;
  /** SVG files that are another pair's (or nobody's) — said out loud. */
  others: string[];
  /** Recorded versions taken out because their file is gone. */
  removed: number;
}

/**
 * Registers existing SVGs for every selected source. One action for the selection,
 * one lease, one summary line — a failure in one folder never hides another's work.
 */
export async function runRegisterFor(c: RegisterCtx, ids: string[]): Promise<void> {
  const tally = { registered: 0, skipped: 0, shown: null as number | null, others: [] as string[], removed: 0 };
  await runRegisterPass(c, ids, {
    kind: "svg",
    one: async (pass, row) => {
      const out = await registerOne(pass, row);
      tally.registered += out.registered;
      tally.skipped += out.skipped;
      tally.removed += out.removed;
      for (const name of out.others) tally.others.push(name);
      if (out.shown !== null) tally.shown = Math.max(tally.shown ?? 0, out.shown);
      return out;
    },
    sum: (rows) => summaryOf({ ...tally, folders: rows.length, ...(rows.length === 1 ? { stem: rows[0].source.stem } : {}) }),
  });
}

function summaryOf(tally: ImportTally): { text: string; err: boolean } {
  log({
    feature: "svg", action: "register-existing",
    detail: `${tally.registered} registered, ${tally.skipped} skipped, ${(tally.others ?? []).length} not this pair's in ${tally.folders} folder(s)`,
    data: { registered: tally.registered, skipped: tally.skipped, folders: tally.folders },
  });
  return importSummary(tally);
}

/** The SVG names in the pair's folder; null when the folder itself cannot be found (nothing can be judged gone). */
async function svgNamesOf(pass: RegisterPass, row: SvgRow): Promise<string[] | null> {
  const names = await pass.folders.namesIn(row.source.dirPath);
  return names === null ? null : names.filter((n) => n.toLowerCase().endsWith(".svg"));
}

/** One pair's folder: drop records whose file is gone, plan from its file names, validate each document, write once. */
async function registerOne(pass: RegisterPass, row: SvgRow): Promise<FolderOutcome> {
  const known = pass.c.refs.metas.get(row.source.id) ?? row.meta ?? metaForSource(row.source, null);
  const listed = await svgNamesOf(pass, row);
  const names = listed ?? [];
  const gone = listed === null ? [] : planMissing(row.source.dirPath, names, known.versions);
  const base = withoutGone(known, gone);
  const plan = planImport(namingOf(row), names, base.versions, pass.siblingsOf(row));
  const repairs = planRepairs(namingOf(row), names, base.versions);
  const read = await readAll(pass, row, base.review, [...plan.fresh, ...repairs]);
  const done: FolderOutcome = { registered: read.records.length, skipped: read.skipped, others: plan.others, removed: gone.length, shown: null };
  if (read.records.length === 0) return gone.length === 0 ? done : save(pass, row, base, done);
  return save(pass, row, applyRecords(withoutRenumbered(base, repairs, read.records), read.records), done);
}

/** The candidate files, each read and validated; unreadable ones are counted. */
async function readAll(
  pass: RegisterPass, row: SvgRow, review: SvgRow["review"], fresh: readonly ExistingFile[],
): Promise<{ records: SvgVersion[]; skipped: number }> {
  const read = await Promise.all(fresh.map((file) => recordOf(pass, row, file, review)));
  const records = read.filter((r): r is SvgVersion => r !== null);
  return { records, skipped: read.length - records.length };
}

/** One file's version record — the same shape a generation writes, marked as found. */
async function recordOf(
  pass: RegisterPass, row: SvgRow, file: ExistingFile, review: SvgRow["review"],
): Promise<SvgVersion | null> {
  const svgPath = row.source.dirPath === "" ? file.name : `${row.source.dirPath}/${file.name}`;
  const read = await readSvgFile(pass.folders.root, svgPath);
  if (read === null) return null;
  const check = validateSvg(read.code);
  if (!check.ok) return null;
  const now = new Date().toISOString();
  // A found file keeps its OWN creation time: registering a year-old artwork must
  // not make it look like today's work in the "SVG created" order.
  const found = read.lastModified === null ? now : new Date(read.lastModified).toISOString();
  return {
    version: file.version, svgPath, status: "generated", review,
    prompt: "", provider: "existing file", model: "", requestedAt: now, completedAt: now, fileTime: found,
    usage: { input: null, output: null, total: null }, cost: { actual: null, estimated: null, currency: "USD", pricing: "", basis: "none" },
    validation: { ok: true, errors: [], warnings: check.warnings, icons: iconCountOf(read.code) },
    batch: null, error: null, requestId: null,
  };
}

function iconCountOf(code: string): number {
  const { doc } = parseSvg(code);
  return doc ? countIcons(doc).icons : 0;
}

/** A repaired record that took its name's number leaves its old number behind. */
function withoutRenumbered(base: PairMeta, repairs: readonly RepairFile[], records: readonly SvgVersion[]): PairMeta {
  const moved = new Set(repairs.filter((r) => r.version !== r.replaces && records.some((rec) => rec.version === r.version)).map((r) => r.replaces));
  return moved.size === 0 ? base : { ...base, versions: base.versions.filter((v) => !moved.has(v.version)) };
}

/**
 * Every record into the pair, then the newest readable one becomes the shown
 * version. The item's own status is put back afterwards: registering a FILE is
 * not a review decision, so an approval or a decline survives it.
 */
function applyRecords(base: PairMeta, records: readonly SvgVersion[]): PairMeta {
  const merged = withReview(records.reduce((meta, record) => withVersion(meta, record), base), base.review);
  const shown = newestReadable(merged.versions);
  return shown === null ? merged : withPreferred(merged, shown);
}

/** Writes the pair's own file; a refused write is counted by the pass and changes no row. */
async function save(pass: RegisterPass, row: SvgRow, meta: PairMeta, done: FolderOutcome): Promise<FolderOutcome> {
  return await savePair(pass, row, meta) ? { ...done, shown: meta.preferred } : { ...done, registered: 0, removed: 0 };
}

/** The button's handler: reads the latest context, so one callback serves every render. */
export function useRegisterActions(ctx: RegisterCtx): Slice<"registerExisting"> {
  const latest = useRef(ctx);
  latest.current = ctx;
  const registerExisting = useCallback((ids: string[]) => {
    void runRegisterFor(latest.current, ids);
  }, []);
  return { registerExisting };
}
