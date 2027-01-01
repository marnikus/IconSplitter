// dbsave.ts — 🗄 Save to DB in SVG to upload (2026-12-25, docs/current/sor/library-save-to-db.md; user: "no option to
// save it DB without exporting"). The checked icons' finished SVG + EPS go to the library database; the folder gets
// nothing and no text is paid for. Icons the database already has as they are now are left alone. It takes the export's
// place while it runs (one at a time, the same Cancel), so the two never build the same icon at once. With ☑ Only from
// the database (onlydatabase.ts) every export is this save, and the rows show its record as they show an export's.
import { notReadYet } from "../ui/databasewords";
import { useCallback, useRef } from "react";
import { withDirCache, type DirHandleLike } from "../lib/fs";
import { rowSettings } from "../lib/upload/decorations";
import type { ExportRecord } from "../lib/upload/export";
import { isPackageRoot } from "../library/packageroot";
import { refreshPackages, savedPackageOf, type SavedPackage } from "../library/packagenotes";
import { logSaved, NO_DATABASE, saveItems, saveLine } from "../library/saveitems";
import type { Slice, UploadCtx } from "./actions";
import { dbPackageOf } from "./dbpackage";
import { dbStemOf, uploadDbState } from "./dbstate";
import { idsWithDbText, textsFromDb } from "./dbtexts";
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
  if (c.refs.root.current === null) return notReadYet();
  if (c.refs.abortExport.current !== null) return "An export or a save to the database is running — cancel it or wait";
  return null;
}

/** The checked rows, each with the text this task has and React has not rendered yet. */
function rowsOf(c: UploadCtx, ids: readonly string[], fresh: ReadonlyMap<string, UploadMetaState>): UploadRow[] {
  const byId = new Map(c.rows.map((row) => [row.source.id, row]));
  return ids.flatMap((id) => { const row = byId.get(id), meta = fresh.get(id); return row === undefined ? [] : [meta === undefined ? row : { ...row, meta }]; });
}

/** What the database lacks, and the texts only it has. Throws with the reason when it does not answer. */
async function planOf(c: UploadCtx, ids: string[], fresh: ReadonlyMap<string, UploadMetaState>): Promise<{ todo: UploadRow[]; texts: Map<string, UploadMetaState> }> {
  if (savedPackageOf(ids[0]) === undefined) await refreshPackages();
  if (savedPackageOf(ids[0]) === undefined) throw new Error(NO_DATABASE);
  const todo = rowsOf(c, ids, fresh).filter((row) => {
    const id = row.source.id;
    return uploadDbState({ row, saved: savedPackageOf(id), settings: rowSettings(c.m.defaults, id, c.m.overrides, c.m.applied), uploadName: getUploadName(id) }) !== "in";
  });
  const have = new Map(todo.map((row): [string, SavedPackage | null | undefined] => [row.source.id, savedPackageOf(row.source.id)]).filter((e): e is [string, SavedPackage] => e[1] != null));
  const texts = await textsFromDb(idsWithDbText(todo, have));
  if (!texts.ok) throw new Error(texts.reason);
  return { todo, texts: new Map([...texts.metas, ...fresh]) };
}

/** Answers what was saved. `fresh`: text an action accepted moments ago (exportactions.ts `runExportBatch`). `quiet`: nobody asked for it (textsave.ts): no bar, a word only when something was not saved. */
export async function runDbSave(latest: Latest, ids: string[], fresh: ReadonlyMap<string, UploadMetaState> = new Map(), { quiet = false } = {}): Promise<readonly string[]> {
  const c = latest.current, abort = new AbortController();
  c.refs.abortExport.current = abort;
  c.dispatch({ type: "running", kind: "export", n: ids.length });
  try {
    const { todo, texts } = await planOf(c, ids, fresh);
    if (texts.size > 0) c.dispatch({ type: "metas", metas: texts });
    const signal = quiet ? new AbortController().signal : abort.signal; // ✕ Cancel ends the user's run, not the saving of what it got
    return await saveRows({ latest, signal, todo, texts, already: ids.length - todo.length, quiet });
  } catch (error) {
    c.say(error instanceof Error ? error.message : NO_DATABASE, true);
    return [];
  } finally {
    c.refs.abortExport.current = null;
    c.dispatch({ type: "running", kind: "export", n: 0 });
  }
}

interface SaveRows { latest: Latest; signal: AbortSignal; todo: UploadRow[]; texts: ReadonlyMap<string, UploadMetaState>; already: number; quiet: boolean }

const textOf = (row: UploadRow, texts: ReadonlyMap<string, UploadMetaState>): UploadMetaState => texts.get(row.source.id) ?? row.meta;

async function saveRows(run: SaveRows): Promise<readonly string[]> {
  const c = run.latest.current, root = withDirCache(c.refs.root.current as DirHandleLike), rows = new Map(run.todo.map((row) => [row.source.id, row]));
  const inkscape = run.todo.some((row) => rowSettings(c.m.defaults, row.source.id, c.m.overrides, c.m.applied).epsConverter === "inkscape");
  const records = new Map<string, ExportRecord>();
  const progress = run.quiet || run.todo.length === 0 ? null : startUploadProgress(c, "database", run.todo.length);
  const { saved, failed } = await saveItems({
    ids: [...rows.keys()], lanes: inkscape ? 1 : LANES, signal: run.signal, step: () => progress?.advance(),
    make: async (id) => {
      const row = rows.get(id)!;
      const args = exportArgsOf(run.latest.current, row, { root, signal: run.signal, freshMeta: run.texts.get(id) });
      const made = await dbPackageOf(args, dbStemOf(row, getUploadName(id)));
      records.set(id, made.record as ExportRecord);
      return made;
    },
  });
  if (isPackageRoot(c.refs.root.current as DirHandleLike)) for (const id of saved) c.dispatch({ type: "run", id, run: { status: "processed", record: records.get(id) ?? null, error: "", stale: false } });
  progress?.finish(run.signal.aborted ? "cancelled" : "completed");
  tell(run, saved, failed);
  return saved;
}

function tell(run: SaveRows, saved: readonly string[], failed: number): void {
  const textless = run.todo.filter((row) => saved.includes(row.source.id) && textOf(row, run.texts).state !== "accepted").length;
  const line = saveLine({ what: "icon", saved: saved.length, failed, already: run.already, stopped: run.signal.aborted, notes: textless > 0 ? [`${textless} without accepted metadata yet`] : [] });
  if (run.todo.length > 0) logSaved(line, failed > 0);
  if (!run.quiet || failed > 0) run.latest.current.say(line, failed > 0);
}
