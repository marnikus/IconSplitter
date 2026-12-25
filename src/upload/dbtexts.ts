// dbtexts.ts — titles and keywords only the database has come back to their rows (2026-12-25,
// docs/current/sor/library-save-to-db.md). An export keeps an icon's text in its export.json; 🗄 Save to DB writes no
// file, and the app itself remembers the texts of the last 512 icons (metacache.ts). Without this the text of an older
// icon would be gone from its row after a reload, and the next save would take it out of the database too.
import { useEffect, useRef, type Dispatch } from "react";
import { packageTexts } from "../lib/library/client";
import { useSavedPackages, type SavedPackage } from "../library/packagenotes";
import type { ExportRecord } from "../lib/upload/export";
import { loadBridgeConfig } from "./configstore";
import { sameDrawing } from "./dbstate";
import { draftFromRecord } from "./recorddraft";
import { metaFromRecord } from "./rowmodel";
import type { UploadAction } from "./statemodel";
import type { UploadMetaState, UploadRow } from "./types";

/** Texts per request: a block carries the prompt and the provider's whole answer, ~4 KB. */
const GROUP = 200;

/** Rows with no text at all, whose saved files carry one for this very drawing. */
export const idsWithDbText = (rows: readonly UploadRow[], saved: ReadonlyMap<string, SavedPackage>): string[] => rows.filter((row) => {
  if (row.meta.state !== "empty") return false;
  const has = saved.get(row.source.id);
  return has !== undefined && has.metadata !== null && sameDrawing(row, has);
}).map((row) => row.source.id);

function metaOf(block: unknown): UploadMetaState {
  const record = { metadata: block } as Pick<ExportRecord, "metadata">;
  const accepted = metaFromRecord(record as ExportRecord, false);
  return accepted.state === "accepted" ? accepted : draftFromRecord(record);
}

/** The rows' texts as the database has them; the reason when it does not answer. */
export async function textsFromDb(ids: readonly string[]): Promise<{ ok: true; metas: Map<string, UploadMetaState> } | { ok: false; reason: string }> {
  const metas = new Map<string, UploadMetaState>();
  for (let i = 0; i < ids.length; i += GROUP) {
    const got = await packageTexts(ids.slice(i, i + GROUP), loadBridgeConfig().url);
    if (!got.ok) return got;
    for (const [id, block] of Object.entries(got.value.texts)) metas.set(id, metaOf(block));
  }
  return { ok: true, metas };
}

/** Each row is asked for once per drawing: an answer that is no text (an older record) is not asked for again and again. */
export function useDbTexts(rows: readonly UploadRow[], dispatch: Dispatch<UploadAction>, on: boolean): void {
  const saved = useSavedPackages();
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!on || saved === null) return;
    const ids = idsWithDbText(rows, saved).filter((id) => !asked.current.has(`${id}\0${saved.get(id)?.at}`));
    if (ids.length === 0) return;
    for (const id of ids) asked.current.add(`${id}\0${saved.get(id)?.at}`);
    void textsFromDb(ids).then((got) => { if (got.ok) dispatch({ type: "metas", metas: got.metas }); });
  }, [rows, dispatch, on, saved]);
}
