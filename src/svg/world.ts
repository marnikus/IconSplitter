// world.ts — Generate SVG follows the top bar's switch (2026-12-28, docs/current/sor/svg-from-database.md): on 📁 Folders the
// remembered folder is opened and scanned, on 🗄 Database the database is listed (databaselist.ts). Never both: what the
// other side showed is gone at once. Work that is still running for a folder keeps it until it is done.
import { useEffect, useRef } from "react";
import { beginScan } from "../lib/scanseq";
import { log } from "../log/logstore";
import { libraryMode, useLibraryMode, type LibraryMode } from "../state/librarymode";
import { listFromDatabase, showsDatabase, useDatabaseNews } from "./databaselist";
import { hasJobs } from "./jobstate";
import { bootSources, type BootArgs, type ScanSetters } from "./scan";
import type { SvgRefs } from "./types";

/** How often running work is looked at. */
const LOOK_MS = 500;
type Setters = ScanSetters & Pick<BootArgs, "loadAll" | "refreshKey"> & Pick<Parameters<typeof useDatabaseNews>[0], "setRowsFn">;

/** Nothing of the other side stays: no row, no record, no folder. */
function clear(refs: SvgRefs, s: Setters): void {
  refs.seq.current = beginScan(refs.seq.current).seq; // a scan still under way shows nothing
  refs.root.current = null;
  refs.scanKey.current = null;
  refs.metas.clear();
  s.setBusy(null);
  s.setRows([]);
  s.setDiscovery(null);
  s.setRootName("");
}

function enter(refs: SvgRefs, s: Setters, mode: LibraryMode, first: boolean): void {
  if (!first) clear(refs, s);
  if (mode === "database") { s.refreshKey(); void listFromDatabase(refs, s); } else void bootSources(refs, s, !first);
}

export function useSvgWorld(refs: SvgRefs, setters: Setters): void {
  const mode = useLibraryMode(), latest = useRef(setters), shown = useRef<LibraryMode | null>(null);
  latest.current = setters;
  useDatabaseNews({ refs, ...setters });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const go = () => {
      if (shown.current === mode) return;
      if (shown.current !== null && hasJobs(refs)) { timer = setTimeout(go, LOOK_MS); return; }
      const first = shown.current === null;
      shown.current = mode;
      enter(refs, latest.current, mode, first);
    };
    go();
    if (timer !== null) latest.current.say("The running work is finished on 📁 Folders first — then the list changes to 🗄 Database");
    return () => { if (timer !== null) clearTimeout(timer); };
  }, [refs, mode]);
}

const FOLDER_WORK = "This works on 📁 Folders only — the database keeps the finished drawings, not the pictures and files they are made from";

/** True = refused, and that was said: this needs a folder, and 🗄 Database has none. */
export function refusedOnDatabase(refs: Pick<SvgRefs, "root">, say: (msg: string, err?: boolean) => void): boolean {
  if (libraryMode() !== "database") return false;
  log({ level: "warn", feature: "svg", action: "folder-work-refused", detail: "Work that needs a folder was asked for on 🗄 Database" });
  say(showsDatabase(refs) ? FOLDER_WORK : "The running work of 📁 Folders is finished first — nothing new is started", true);
  return true;
}
