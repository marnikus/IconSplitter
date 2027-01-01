// textsave.ts — on 🗄 Database the finished files of an icon take its new text and name by themselves (2027-01-01,
// docs/current/sor/upload-auto-name.md): not only at the end of a long run, because the app itself remembers the texts of 512
// icons only (metacache.ts) and every one is paid for. On 📁 Folders nothing is exported unasked (upload-metadata-acceptance.md).
import { useEffect, useRef } from "react";
import { savedPackageOf, saveWorkOf, setSaveWork, useSavedPackages } from "../library/packagenotes";
import { sleep } from "../lib/yield";
import type { UploadCtx } from "./actions";
import { runDbSave } from "./dbsave";
import { onlyDatabase } from "./onlydatabase";
import { namesFor, unnamed } from "./rownames";
import type { Latest, UploadMetaState } from "./types";
import { setUploadNamesBatch } from "./uploadnamestore";

/** So many texts, or so long after the first one, are one save: after each the other lists are told. */
export const textSaveTiming = { group: 24, waitMs: 30_000, lookMs: 200 };

export interface TextSaver { add: (id: string, meta: UploadMetaState) => void; /** The run is over: resolves when all of them are saved, or refused. */ end: () => Promise<void> }

/** One save at a time, and none beside an export the user started. */
async function saveNow(latest: Latest, waiting: Map<string, UploadMetaState>): Promise<void> {
  while (latest.current.refs.abortExport.current !== null) await sleep(textSaveTiming.lookMs);
  const now = new Map(waiting);
  waiting.clear();
  if (now.size === 0 || !onlyDatabase()) return;
  const saved = new Set(await runDbSave(latest, [...now.keys()], now, { quiet: true }));
  for (const id of now.keys()) if (!saved.has(id) && saveWorkOf(id)?.busy === true) setSaveWork(id, null); // it had them already, or the database does not answer
}

export function textSaver(latest: Latest): TextSaver {
  const waiting = new Map<string, UploadMetaState>();
  let timer: ReturnType<typeof setTimeout> | null = null, going: Promise<void> | null = null;
  const go = (): Promise<void> => {
    if (timer !== null) { clearTimeout(timer); timer = null; }
    going ??= saveNow(latest, waiting).finally(() => { going = null; if (waiting.size > 0) soon(); });
    return going;
  };
  const soon = () => { if (waiting.size >= textSaveTiming.group) void go(); else timer ??= setTimeout(() => { void go(); }, textSaveTiming.waitMs); };
  return {
    add: (id, meta) => {
      if (!onlyDatabase()) return;
      waiting.set(id, meta);
      setSaveWork(id, { busy: true, failed: null }); // the row says "Saving…", not "Changed · save"
      soon();
    },
    end: async () => { while (waiting.size > 0 || going !== null) await go(); },
  };
}

/**
 * A text that came some other way — from the database, another window, before 2027 — names its icon when the list is read.
 * Files it has are made again with the name; the first ones are not made here but by themselves (library/filefollower.ts).
 */
export function useTextNames(ctx: UploadCtx): void {
  const latest = useRef(ctx), answered = useSavedPackages() !== null;
  const idle = answered && ctx.m.busy === null && ctx.m.runningMeta + ctx.m.runningExport === 0;
  latest.current = ctx;
  useEffect(() => {
    if (!idle || !onlyDatabase()) return;
    const rows = unnamed(ctx.rows), names = rows.flatMap((row) => namesFor(row, row.meta.metadata!)), ids = new Set(names.map((n) => n.id));
    if (names.length === 0) return;
    setUploadNamesBatch(names);
    const saver = textSaver(latest);
    for (const row of rows) if (ids.has(row.source.id) && savedPackageOf(row.source.id) != null) saver.add(row.source.id, row.meta);
    void saver.end();
  }, [idle, ctx.rows]);
}
