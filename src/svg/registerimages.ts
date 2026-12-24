// registerimages.ts — take the AI SOURCE images that are ALREADY in the folder
// into the pair's own image history (Generate SVG tab, user request 2026-11-02).
//
// The tab shows the AI image the pair was approved with, plus whatever
// regenerations its own runs wrote. An image made earlier — an older build, a
// hand copy, the original before a split, a regeneration nobody recorded — sits in
// the same folder and stays invisible: the row keeps showing the wrong artwork and
// the file has to be remade. This action reads the folder once, records each
// matching PNG under the version its NAME says (`<stem>_v3.png` → v3, anything
// unnumbered → the next free number), and makes the newest NUMBERED one main.
//
// Honest edges: a file that is not a readable PNG is counted and said out loud,
// never recorded; a folder that holds only the pair's own image changes nothing
// and says so; a busy source is refused; nothing on disk is renamed or deleted.
// The pass itself — lease, bar, many folders at once, one redraw — is registerpass.ts.

import { useCallback, useRef } from "react";
import { imageSummary, planImageImport, planImageRepairs, type FreshImage, type ImageTally } from "../lib/imgimport";
import type { PairMeta } from "../lib/pairmeta";
import { NO_COST } from "../lib/svgmodel";
import type { ImageVersion } from "../lib/svgimgreg";
import { log } from "../log/logstore";
import { listPairImages, provePng } from "./imgfiles";
import { baseNameOf, namingOf, type RegisterCtx } from "./registernames";
import { runRegisterPass, savePair, type RegisterPass } from "./registerpass";
import { metaForSource } from "./sources";
import type { SvgRow } from "./types";
import type { Slice } from "./actions";

/** What one folder contributed, so the caller can report it honestly. */
interface FolderOutcome {
  registered: number;
  skipped: number;
  others: string[];
  /** The version that became the main image, when one did. */
  shown: number | null;
  /** Records re-pointed at the file their folder holds (2026-11-17). */
  repaired: number;
}

/**
 * Registers existing AI sources for every selected source. One action for the
 * selection, one lease, one summary line — a failure in one folder never hides
 * another's work.
 */
export async function runRegisterImagesFor(c: RegisterCtx, ids: string[]): Promise<void> {
  const tally = { registered: 0, repaired: 0, skipped: 0, shown: null as number | null, others: [] as string[] };
  await runRegisterPass(c, ids, {
    kind: "images",
    one: async (pass, row) => {
      const out = await registerOne(pass, row);
      tally.registered += out.registered;
      tally.repaired += out.repaired;
      tally.skipped += out.skipped;
      for (const name of out.others) tally.others.push(name);
      if (out.shown !== null) tally.shown = Math.max(tally.shown ?? 0, out.shown);
      return out;
    },
    sum: (rows) => summaryOf({ ...tally, folders: rows.length, ...(rows.length === 1 ? { stem: rows[0].source.stem, original: rows[0].source.name } : {}) }),
  });
}

function summaryOf(tally: ImageTally): { text: string; err: boolean } {
  log({
    feature: "svg", action: "register-images",
    detail: `${tally.registered} registered, ${tally.skipped} skipped in ${tally.folders} folder(s)`,
    data: { registered: tally.registered, skipped: tally.skipped, folders: tally.folders },
  });
  return imageSummary(tally);
}

/** The names this pass must never re-register: the pair's own AI image and its reference. */
function skipOf(row: SvgRow): string[] {
  const reference = baseNameOf(row.source.sourcePath);
  return [row.source.name, ...(reference === null ? [] : [reference])];
}

/** One pair's folder: plan from its file names, prove each PNG, write once. */
async function registerOne(pass: RegisterPass, row: SvgRow): Promise<FolderOutcome> {
  const base = pass.c.refs.metas.get(row.source.id) ?? row.meta ?? metaForSource(row.source, null);
  const files = await listPairImages(pass.folders.namesIn, row.source.dirPath);
  const plan = planImageImport({
    self: namingOf(row), files, versions: base.imageVersions, siblings: pass.siblingsOf(row), skip: skipOf(row),
  });
  const repairs = planImageRepairs(files, base.imageVersions);
  const empty: FolderOutcome = { registered: 0, skipped: 0, others: plan.others, shown: null, repaired: 0 };
  if (plan.fresh.length === 0 && repairs.length === 0) return empty;
  const read = await recordsOf(pass, [...plan.fresh, ...repairs]);
  if (read.records.length === 0) return { ...empty, skipped: read.skipped };
  const done = read.records.filter((r) => repairs.some((x) => x.version === r.version));
  // only a re-found FAILED attempt moves the main pointer on its own (2026-11-17):
  // re-pointing a stale path must not change the image the pair shows
  const reMain = done.filter((r) => repairs.some((x) => x.version === r.version && x.wasFailed)).map((r) => r.version);
  const meta = applyRecords(base, read.records, plan.named, reMain);
  // a re-pointed record is not a NEW registration: the two counts stay apart (2026-11-17)
  return save(pass, row, meta, { registered: read.records.length - done.length, skipped: read.skipped, others: plan.others, shown: null, repaired: done.length });
}

/** Each candidate proved to be a readable PNG; unreadable ones are counted. */
async function recordsOf(
  pass: RegisterPass, fresh: readonly FreshImage[],
): Promise<{ records: ImageVersion[]; skipped: number }> {
  const read = await Promise.all(fresh.map(async (file) => {
    const png = await provePng(pass.folders.root, file.path);
    return png === null ? null : recordOf(file, png.time);
  }));
  const records = read.filter((r): r is ImageVersion => r !== null);
  return { records, skipped: read.length - records.length };
}

/** One image's version record — the same shape a regeneration writes, marked as found. */
function recordOf(file: FreshImage, foundAt: number | null): ImageVersion {
  // A found image keeps its OWN time, so "AI source created" is the artwork's age.
  const updatedAt = foundAt === null ? new Date().toISOString() : new Date(foundAt).toISOString();
  return {
    version: file.version, file: file.path, status: "done", prompt: "", model: "existing file",
    requestId: null, error: null, updatedAt,
    usage: { input: null, output: null, total: null }, cost: { ...NO_COST },
  };
}

/**
 * Every record into the pair, then the newest NUMBERED one becomes the main image.
 * An unnumbered file never moves the pointer on its own: it is taken in so it is
 * visible, but the image the pair shows stays what the user chose.
 */
function applyRecords(base: PairMeta, records: readonly ImageVersion[], named: number | null, repaired: readonly number[] = []): PairMeta {
  // a repaired record replaces its failed one (same number)
  const kept = base.imageVersions.filter((v) => !records.some((r) => r.version === v.version));
  const versions = [...kept, ...records].sort((a, b) => a.version - b.version);
  const newest = Math.max(named ?? 0, ...repaired);
  const preferred = newest === 0 ? base.imagePreferred : Math.max(base.imagePreferred ?? 0, newest);
  return { ...base, imageVersions: versions, imagePreferred: preferred };
}

/** Writes the pair's own file; a refused write is counted by the pass and changes no row. */
async function save(pass: RegisterPass, row: SvgRow, meta: PairMeta, done: FolderOutcome): Promise<FolderOutcome> {
  if (!await savePair(pass, row, meta)) return { ...done, registered: 0, repaired: 0 };
  const changed = meta.imagePreferred !== null && meta.imagePreferred !== (row.meta?.imagePreferred ?? null);
  return { ...done, shown: changed ? meta.imagePreferred : null };
}

/** The button's handler: reads the latest context, so one callback serves every render. */
export function useRegisterImageActions(ctx: RegisterCtx): Slice<"registerImages"> {
  const latest = useRef(ctx);
  latest.current = ctx;
  const registerImages = useCallback((ids: string[]) => {
    void runRegisterImagesFor(latest.current, ids);
  }, []);
  return { registerImages };
}
