// dbsave.ts — 🗄 Save to DB in SVG to upload (2026-12-25, docs/current/sor/library-save-to-db.md; user: "no option to
// save it DB without exporting"). The checked icons' finished SVG + EPS go to the library database; the folder gets
// nothing and no text is paid for. Icons the database already has as they are now are left alone. It takes the export's
// place while it runs (one at a time, the same Cancel), so the two never build the same icon at once.
import { useCallback, useRef } from "react";
import { withDirCache, type DirHandleLike } from "../lib/fs";
import { rowSettings } from "../lib/upload/decorations";
import { refreshPackages, savedPackageOf, type SavedPackage } from "../library/packagenotes";
import { logSaved, NO_DATABASE, saveItems, saveLine } from "../library/saveitems";
import type { Slice, UploadCtx } from "./actions";
import { dbPackageOf } from "./dbpackage";
import { dbStemOf, uploadDbState } from "./dbstate";
import { idsWithDbText, textsFromDb } from "./dbtexts";
import { rowOf } from "./exportactions";
import { exportArgsOf } from "./exportargs";
import { startUploadProgress } from "./processprogress";
import type { Latest, UploadMetaState, UploadRow } from "./types";
import { getUploadName } from "./uploadnamestore";

/** Icons made at once: the work is on the page's own thread, so more would only wait for each other. */
const LANES = 4;

export function useDbSaveActions(ctx: UploadCtx): Slice<"saveToDb"> {
  const latest = useRef(ctx);
  latest.current = ctx;
  const saveToDb = useCallback((ids: string[]) => {
    const c = latest.current, why = saveGuard(c, ids);
    if (why !== null) return c.say(why, true);
    void runDbSave(latest, ids);
  }, []);
  return { saveToDb };
}

function saveGuard(c: UploadCtx, ids: string[]): string | null {
  if (ids.length === 0) return "Select at least one icon first";
  if (c.refs.root.current === null) return "Open a folder first";
  if (c.refs.abortExport.current !== null) return "An export or a save to the database is running — cancel it or wait";
  return null;
}

/** What the database lacks, and the texts only it has. Throws with the reason when it does not answer. */
async function planOf(c: UploadCtx, ids: string[]): Promise<{ todo: UploadRow[]; texts: Map<string, UploadMetaState> }> {
  if (savedPackageOf(ids[0]) === undefined) await refreshPackages();
  if (savedPackageOf(ids[0]) === undefined) throw new Error(NO_DATABASE);
  const rows = ids.map((id) => rowOf(c, id)).filter((row): row is UploadRow => row !== null);
  const todo = rows.filter((row) => {
    const id = row.source.id;
    return uploadDbState({ row, saved: savedPackageOf(id), settings: rowSettings(c.m.defaults, id, c.m.overrides, c.m.applied), uploadName: getUploadName(id) }) !== "in";
  });
  const have = new Map(todo.map((row): [string, SavedPackage | null | undefined] => [row.source.id, savedPackageOf(row.source.id)]).filter((e): e is [string, SavedPackage] => e[1] != null));
  const texts = await textsFromDb(idsWithDbText(todo, have));
  if (!texts.ok) throw new Error(texts.reason);
  return { todo, texts: texts.metas };
}

async function runDbSave(latest: Latest, ids: string[]): Promise<void> {
  const c = latest.current, abort = new AbortController();
  c.refs.abortExport.current = abort;
  c.dispatch({ type: "running", kind: "export", n: ids.length });
  try {
    const { todo, texts } = await planOf(c, ids);
    if (texts.size > 0) c.dispatch({ type: "metas", metas: texts });
    await saveRows({ latest, signal: abort.signal, todo, texts, already: ids.length - todo.length });
  } catch (error) {
    c.say(error instanceof Error ? error.message : NO_DATABASE, true);
  } finally {
    c.refs.abortExport.current = null;
    c.dispatch({ type: "running", kind: "export", n: 0 });
  }
}

interface SaveRows { latest: Latest; signal: AbortSignal; todo: UploadRow[]; texts: ReadonlyMap<string, UploadMetaState>; already: number }

const textOf = (row: UploadRow, texts: ReadonlyMap<string, UploadMetaState>): UploadMetaState => texts.get(row.source.id) ?? row.meta;

async function saveRows(run: SaveRows): Promise<void> {
  const c = run.latest.current, root = withDirCache(c.refs.root.current as DirHandleLike), rows = new Map(run.todo.map((row) => [row.source.id, row]));
  const inkscape = run.todo.some((row) => rowSettings(c.m.defaults, row.source.id, c.m.overrides, c.m.applied).epsConverter === "inkscape");
  const progress = run.todo.length === 0 ? null : startUploadProgress(c, "database", run.todo.length);
  const { saved, failed } = await saveItems({
    ids: [...rows.keys()], lanes: inkscape ? 1 : LANES, signal: run.signal, step: () => progress?.advance(),
    make: (id) => {
      const row = rows.get(id)!;
      const args = exportArgsOf(run.latest.current, row, { root, signal: run.signal, freshMeta: run.texts.get(id) });
      return dbPackageOf(args, dbStemOf(row, getUploadName(id)));
    },
  });
  progress?.finish(run.signal.aborted ? "cancelled" : "completed");
  const textless = saved.filter((id) => textOf(rows.get(id)!, run.texts).state !== "accepted").length;
  const line = saveLine({ what: "icon", saved: saved.length, failed, already: run.already, stopped: run.signal.aborted, notes: textless > 0 ? [`${textless} without accepted metadata yet`] : [] });
  if (progress !== null) logSaved(line, failed > 0);
  c.say(line, failed > 0);
}
