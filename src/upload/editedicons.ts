// editedicons.ts — icons whose finished files carry another name, or were made with another look, than SVG to upload has for
// them now (2027-01-01, docs/current/sor/library-saves-itself.md): their files are saved again by themselves, as a changed
// sheet's are (svgBuilder/editedsheets.ts). Their text stays the files' own: a new one is saved by textsave.ts when it is
// accepted, and a draft is nothing to save. Who makes the files is library/filefollower.ts.
import { useEffect, useRef } from "react";
import { savedPackages, type SavedPackage } from "../lib/library/client";
import { editedProblem, type FileProblem } from "../lib/library/filelinks";
import { rowSettings } from "../lib/upload/decorations";
import type { IconMetadata } from "../lib/upload/meta";
import { settingsFingerprint, type UploadSettings } from "../lib/upload/settings";
import { breather } from "../lib/yield";
import type { FilesMaker } from "../library/filefollower";
import { filesEdited, followState, isFollowed } from "../library/filefollow";
import type { PackageState } from "../library/PackageNote";
import { refreshPackages, savedPackageOf, saveWorkOf, useSavedPackages } from "../library/packagenotes";
import type { UploadCtx } from "./actions";
import { loadBridgeConfig } from "./configstore";
import { dbSettings, dbStemOf, madeWith, sameDrawing, sameName, uploadDbState, type RowFiles } from "./dbstate";
import { readFilesUpdate } from "./filesupdate";
import { restoredMeta } from "./metacache";
import { onlyDatabase } from "./onlydatabase";
import { settingsAreStored } from "./settingsstore";
import { EMPTY_META, type UploadRow } from "./types";
import { getUploadName, rereadUploadNames, useUploadNames } from "./uploadnamestore";

interface RowNow { row: UploadRow; settings: UploadSettings; uploadName: string | null }

/** What its files would be now, when that is not what they are. A redrawn icon is not meant: the database says that itself. */
export function rowEdit({ row, settings, uploadName }: RowNow, saved: SavedPackage | null | undefined): FileProblem | null {
  if (saved == null || !sameDrawing(row, saved)) return null;
  const stem = dbStemOf(row, uploadName), renamed = uploadName !== null && !sameName(row, saved, stem); // without a given name the row may know only an older one
  if (!renamed && saved.eps && madeWith(saved.settings, settings)) return null;
  return editedProblem(row.source.id, "icon", { name: saved.name ?? stem, made: `${stem} ${settingsFingerprint(dbSettings(settings))}` });
}

const hasDraft = ({ row, saved }: RowFiles): boolean => row.meta.state !== "accepted" && saved?.metadata?.state === "accepted";
/** What the row says: what the app saves by itself asks for nothing, and a draft beside finished files is nothing to save. */
export function rowDbState(p: RowFiles): PackageState | null {
  const plain = uploadDbState(p), follow = followState();
  if (!follow.on || (plain !== "changed" && plain !== "no-eps")) return plain;
  const edit = rowEdit(p, p.saved);
  if (edit !== null) return !follow.stopped && isFollowed(edit, follow) ? "saves" : plain;
  return hasDraft(p) ? uploadDbState({ ...p, row: { ...p.row, meta: EMPTY_META } }) : plain;
}

/** The tab, while it is there: it alone has the rows. */
let tab: (() => UploadCtx) | null = null;

/** Accepted on the Upload tab: its row has it too, so that an older one is not saved over it. */
export function rowTakesText(id: string, meta: IconMetadata): void {
  tab?.().dispatch({ type: "meta", id, meta: restoredMeta({ state: "accepted", meta }) });
}

interface Looked { of: readonly unknown[]; edit: FileProblem | null }
/** Thousands of rows are looked at before every piece of work; a row is worked out again when something of it changed. */
let looked = new Map<string, Looked>();
const same = (a: readonly unknown[], b: readonly unknown[]): boolean => a.every((v, i) => v === b[i]);

function editOf(row: UploadRow, { m }: UploadCtx, saved: SavedPackage | null | undefined): Looked {
  const id = row.source.id, uploadName = getUploadName(id), had = looked.get(id);
  const of = [row.source, row.sourceHash, row.record, saved, uploadName, m.defaults, m.overrides[id], m.applied[id]];
  if (had !== undefined && same(had.of, of)) return had;
  return { of, edit: rowEdit({ row, settings: rowSettings(m.defaults, id, m.overrides, m.applied), uploadName }, saved) };
}

async function editsIn(c: UploadCtx, rows: readonly UploadRow[], saved: (id: string) => SavedPackage | null | undefined): Promise<FileProblem[]> {
  const breathe = breather(), next = new Map(looked), out: FileProblem[] = [];
  for (const row of rows) {
    await breathe();
    const one = editOf(row, c, saved(row.source.id));
    next.set(row.source.id, one);
    if (one.edit !== null && saveWorkOf(row.source.id)?.busy !== true) out.push(one.edit); // it is being saved with its new text
  }
  looked = next;
  return out;
}

/** What is due now; the notes of this page may be older than what the database has. */
async function editedRows(): Promise<readonly FileProblem[]> {
  const c = tab?.();
  if (c === undefined || !onlyDatabase() || !settingsAreStored(c.m)) return []; // another window of the app has changed them: that one saves
  rereadUploadNames();
  if (savedPackageOf("") === undefined) await refreshPackages();
  const seen = new Set((await editsIn(c, c.rows, savedPackageOf)).map((p) => p.id));
  if (seen.size === 0) return [];
  const got = await savedPackages([...seen], loadBridgeConfig().url), now = tab?.();
  return got.ok && now !== undefined ? editsIn(now, now.rows.filter((row) => seen.has(row.source.id)), (id) => got.value.get(id) ?? null) : [];
}

/** The files of icons with another name or look follow by themselves. */
export const editedIcons: FilesMaker = {
  takes: (p) => p.kind === "edited",
  later: async () => { const c = tab?.(); return c !== undefined && (c.m.busy !== null || c.refs.abortExport.current !== null); },
  edited: editedRows,
  open: (ids, signal) => readFilesUpdate(ids, signal, true),
};

/** The tab joins: whatever changes a name or a look in it, the files follow. */
export function useEditedIcons(ctx: UploadCtx): void {
  const latest = useRef(ctx), names = useUploadNames(), known = useSavedPackages() !== null, { defaults, overrides, applied } = ctx.m;
  latest.current = ctx;
  useEffect(() => {
    const mine = () => latest.current;
    tab = mine;
    return () => { if (tab === mine) tab = null; looked = new Map(); };
  }, []);
  useEffect(() => { if (known && onlyDatabase()) filesEdited(); }, [known, ctx.rows, names, defaults, overrides, applied]);
}
