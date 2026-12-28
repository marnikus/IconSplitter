// loadlist.ts — how SVG to upload fills its list (split out of useUpload.ts 2026-12-26): from the folder it works in, or,
// on 🗄 Database, from the library database (onlydatabase.ts). Never from both.
import { useCallback, useMemo, useRef, type Dispatch } from "react";
import type { DirHandleLike } from "../lib/fs";
import { beginScan } from "../lib/scanseq";
import { isPackageRoot, PACKAGE_ROOT_NAME } from "../library/packageroot";
import { LOCKED_NOTE, rootAccess } from "../state/tabroot";
import type { UploadRowSource } from "./discovery";
import { interruptedIds } from "./jobstore";
import { onlyDatabase, rootToRead, useOnlyDatabase } from "./onlydatabase";
import { assembleRows, pruneChecked } from "./rowmodel";
import { scanUpload, type UploadScanSetters } from "./scan";
import type { UploadAction, UploadModel } from "./statemodel";
import type { UploadRefs } from "./types";

type Say = (msg: string, err?: boolean) => void;
interface Loader { refs: UploadRefs; dispatch: Dispatch<UploadAction>; setters: UploadScanSetters; say: Say }

/**
 * The scan bridge: scanUpload commits the discovered SOURCES; this hook then
 * assembles the UI rows (export.json + source hash per pair) and commits those
 * once. The snapshot key inside scanUpload still makes an unchanged scan a
 * no-op.
 */
export function useLoadAll(refs: UploadRefs, dispatch: Dispatch<UploadAction>, say: Say, model: UploadModel): (audible?: boolean) => void {
  const modelRef = useRef(model), turn = useRef(0), fromDatabase = useRef(false);
  modelRef.current = model;
  const setters = useMemo<UploadScanSetters>(() => ({
    setRootName: (name) => dispatch({ type: "root", name }),
    setRows: (sources) => assembleAndCommit(refs, dispatch, modelRef, sources),
    setDiscovery: (d) => dispatch({ type: "discovery", discovery: d }),
    setBusy: (b) => dispatch({ type: "busy", busy: b }),
    say,
  }), [dispatch, refs, say]);
  const loadAll = useCallback((audible = false) => {
    const mine = ++turn.current, root = refs.root.current as DirHandleLike | null;
    if (onlyDatabase() || fromDatabase.current) {
      fromDatabase.current = onlyDatabase();
      void loadChosen({ refs, dispatch, setters, say }, () => mine === turn.current, audible);
    } else if (root !== null) void scanUpload(refs, root, setters, audible);
  }, [refs, dispatch, setters, say]);
  useOnlyDatabase(model.runningMeta + model.runningExport === 0, { load: loadAll, leave: () => { turn.current += 1; leaveSide({ refs, dispatch, setters, say }); } });
  return loadAll;
}

/** The database's list, or the way back from it to the folder. What cannot be read leaves an empty list and its reason, never the other one's icons. */
async function loadChosen(l: Loader, current: () => boolean, audible: boolean): Promise<void> {
  if (onlyDatabase() !== isPackageRoot(l.refs.root.current as DirHandleLike | null)) leaveSide(l);
  l.setters.setBusy("Reading the database…");
  const { root, reason } = await rootToRead(l.refs.root.current as DirHandleLike | null);
  if (!current()) return; // turned again, or asked for once more
  if (root !== l.refs.root.current) l.refs.scanKey.current = null; // rows still being made for the one before are dropped: this one shows its own, also when nothing changed
  l.refs.root.current = root;
  l.setters.setBusy(null);
  if (root !== null && (await rootAccess(root)) === "open") return scanUpload(l.refs, root, l.setters, audible);
  if (!onlyDatabase()) l.setters.setRootName(root?.name ?? "");
  showNothing(l);
  if (reason !== undefined) l.say(`Database not available — ${reason}`, true);
  else if (root !== null) l.say(LOCKED_NOTE);
}

/** Nothing of the side the tab leaves stays: no folder, no row of it — a row still on the screen would read its picture there. */
function leaveSide(l: Loader): void {
  l.refs.seq = beginScan(l.refs.seq).seq; // a scan still under way shows nothing
  l.refs.root.current = null;
  l.setters.setBusy(null);
  l.setters.setRootName(onlyDatabase() ? PACKAGE_ROOT_NAME : "");
  showNothing(l);
}

function showNothing(l: Loader): void {
  l.refs.scanKey.current = null;
  l.dispatch({ type: "rows", rows: [] });
  l.setters.setDiscovery(null);
}

/** Reads every pair's record + source hash, then commits the assembled rows. */
async function assembleAndCommit(
  refs: UploadRefs, dispatch: Dispatch<UploadAction>,
  modelRef: { current: UploadModel }, sources: UploadRowSource[],
): Promise<void> {
  const root = refs.root.current as DirHandleLike | null;
  if (root === null) return;
  const interrupted = new Set(refs.journal.current.pending().map((e) => e.rowId));
  const interruptedJobs = new Set(interruptedIds());
  const m = modelRef.current;
  const rows = await assembleRows(root, sources, {
    defaults: m.defaults, overrides: m.overrides, applied: m.applied, interrupted, interruptedJobs,
  });
  if (refs.root.current !== root) return; // the tab reads something else by now
  dispatch({ type: "rows", rows });
  pruneChecked(rows);
}
