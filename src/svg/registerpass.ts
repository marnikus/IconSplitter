// registerpass.ts — what the base icon's two register passes share (existing
// SVGs, existing AI sources; one file since 2026-12-24): the checks and the lease
// before the first folder, the engine they run on (registerpool — the styles
// pass's own), the guarded pair-file write, ONE redraw of the list at the end,
// and the folders that could not be read or saved, said in the summary line.

import type { PairMeta } from "../lib/pairmeta";
import type { DirHandleLike } from "../lib/fs";
import type { Naming } from "../lib/foldernames";
import { reserveSources, SOURCE_BUSY } from "./jobstate";
import { siblingIndex, usableRow, type RegisterCtx } from "./registernames";
import { eachFolder, openPassFolders, type PassFolders, type RegisterCounts } from "./registerpool";
import { beginRegister, type RegisterKind } from "./registerprogress";
import { rebuiltRow } from "./styles";
import type { SvgRow } from "./types";

/** One pass while it runs. */
export interface RegisterPass {
  c: RegisterCtx;
  folders: PassFolders;
  /** The other pairs in the row's folder: only they can contest a file name. */
  siblingsOf: (row: SvgRow) => Naming[];
  /** The folder the user had picked when the pass began. */
  picked: DirHandleLike;
  saved: Set<string>;
  unread: string[];
  unsaved: string[];
}

export interface PassJob {
  kind: RegisterKind;
  /** One pair's folder: read, planned, proved and saved. */
  one: (pass: RegisterPass, row: SvgRow) => Promise<RegisterCounts>;
  /** The summary line, once every folder settled (and the log entry). */
  sum: (rows: readonly SvgRow[]) => { text: string; err: boolean };
}

/** One action for the selection, one lease, one bar, one summary line. */
export async function runRegisterPass(c: RegisterCtx, ids: readonly string[], job: PassJob): Promise<void> {
  const picked = c.refs.root.current as DirHandleLike | null;
  if (picked === null) return c.say("No folder is open — nothing to look at", true);
  const byId = new Map(c.rows.map((r) => [r.source.id, r]));
  const rows = ids.map((id) => byId.get(id)).filter(usableRow);
  if (rows.length === 0) return c.say("Select the items whose folder should be checked", true);
  const release = reserveSources(c, rows.map((r) => r.source.id));
  if (release === null) return c.say(SOURCE_BUSY, true);
  const bar = beginRegister(c.refs, job.kind, rows.length), folders = await openPassFolders(picked, rows.map((r) => r.source.dirPath));
  const pass: RegisterPass = { c, picked, folders, siblingsOf: siblingIndex(c.rows), saved: new Set(), unread: [], unsaved: [] };
  try {
    await eachFolder(bar, rows, {
      atOnce: folders.atOnce,
      nameOf: (row) => row.source.name,
      one: (row) => job.one(pass, row),
      failed: (row) => { pass.unread.push(row.source.name); },
    });
  } finally {
    folders.close();
    showSaved(pass);
    release();
  }
  const line = job.sum(rows);
  const trouble = troubleOf(pass);
  c.say(line.text + trouble, line.err || trouble !== "");
}

/** Every pair the pass saved, redrawn in ONE list update — a redraw per pair is what made a long list slow. */
function showSaved({ c, picked, saved }: RegisterPass): void {
  if (saved.size === 0 || c.refs.root.current !== picked) return;
  const metaOf = (id: string) => c.refs.metas.get(id);
  c.setRowsFn((rows) => rows.map((r) => {
    const meta = saved.has(r.source.id) ? metaOf(r.source.id) : undefined;
    return meta === undefined ? r : rebuiltRow(r, meta, false, metaOf);
  }));
}

function troubleOf({ unread, unsaved }: RegisterPass): string {
  const named = (names: readonly string[]) => `(${names.slice(0, 3).join(", ")}${names.length > 3 ? ", …" : ""})`;
  const read = unread.length === 0 ? "" : ` · ${unread.length} folder${unread.length === 1 ? "" : "s"} could not be read ${named(unread)}`;
  const saved = unsaved.length === 0 ? "" : ` · ${unsaved.length} item${unsaved.length === 1 ? "" : "s"} could not be saved, nothing changed there ${named(unsaved)}`;
  return read + saved;
}

/**
 * Writes the pair's own file. False when the write is refused, or when another
 * folder was picked meanwhile: that pair's row stays as it was and the summary
 * names it.
 */
export async function savePair(pass: RegisterPass, row: SvgRow, meta: PairMeta): Promise<boolean> {
  const { refs } = pass.c;
  try {
    if (refs.root.current !== pass.picked) throw new Error("another folder is open now");
    await pass.folders.save(row.source.metaPath, meta);
  } catch {
    pass.unsaved.push(row.source.name);
    return false;
  }
  refs.metas.set(row.source.id, meta);
  pass.saved.add(row.source.id);
  return true;
}
