// useBuilderBoot.ts — restore this tab's remembered root and shared key, and
// provide the one scan-ticket ref plus the plain scan setters.
import { useEffect, useRef } from "react";
import { beginScan, SCAN_IDLE, type ScanSeq } from "../lib/scanseq";
import type { DirHandleLike } from "../lib/fs";
import type { KeyRead } from "../lib/keyvault";
import { readGeminiKey } from "../upload/keystore";
import { keyInfoOf } from "./model";
import type { BuilderModel } from "./model";
import { scanBuilderRoot, type BuilderScanRefs } from "./scan";
import { useLibraryMode, type LibraryMode } from "../state/librarymode";
import { bootTabRoot } from "../state/tabroot";
import { restoreNewerLists } from "./listbackup";
import { loadArtboards } from "./artboardstore";
import { loadTemplates } from "./templatestore";
import type { BuilderDiscovery } from "./discovery";
import { onDatabase } from "./sheetworld";

export interface BuilderBoot {
  scanRefs: { current: BuilderScanRefs };
  setRoot: (root: DirHandleLike | null) => void;
  setDiscovery: (found: BuilderDiscovery | null) => void;
  setBusy: (busy: string | null) => void;
  say: (message: string, error?: boolean) => void;
}

interface RestoreArgs {
  scanRefs: { current: BuilderScanRefs };
  setters: Pick<BuilderBoot, "setRoot" | "setDiscovery" | "setBusy" | "say">;
  patch: (value: Partial<BuilderModel>) => void;
  supported: boolean;
}

/** On 🗄 Database (2026-12-28) no folder is open: what 📁 Folders showed is gone at once, a scan still under way shows nothing. */
function closeFolder(refs: BuilderScanRefs, patch: RestoreArgs["patch"]): void {
  refs.seq = beginScan(refs.seq).seq;
  refs.scanKey.current = null;
  patch({ root: null, discovery: null, libraryRepo: null, svgTexts: {}, iconMap: null, booting: false });
}

/**
 * The remembered folder, rescanned at start; `booting` ends either way (2026-11-15: pictures wait for it). Only on
 * 📁 Folders: when the top bar's switch comes back to it, the folder is opened and scanned again.
 */
function useRestoredRoot({ scanRefs, setters, patch, supported }: RestoreArgs): void {
  const mode = useLibraryMode(), was = useRef<LibraryMode | null>(null);
  useEffect(() => {
    let alive = true;
    const again = was.current !== null && was.current !== mode;
    was.current = mode;
    if (again && mode === "database") { closeFolder(scanRefs.current, patch); return undefined; }
    if (!supported) { void restoreLists(patch, () => alive).finally(() => patch({ booting: false })); return () => { alive = false; }; }
    void (async () => {
      if (!again) await restoreLists(patch, () => alive);
      try {
        // the start every folder tab shares (state/tabroot): the folder shows at once — also when the
        // browser still wants a click before it can be read (it used to stay empty, 2026-11-28)
        await bootTabRoot("builder", {
          show: (root) => { if (alive) setters.setRoot(root); },
          scan: async (root) => { if (alive) await scanBuilderRoot(scanRefs.current, root, { ...setters, setIconMap: (iconMap) => patch({ iconMap }) }); },
          say: (message, error) => { if (alive) setters.say(message, error); },
        }, again);
      } catch {
        if (alive) setters.say("Saved folder could not be restored — open it again", true);
      } finally {
        if (alive) patch({ booting: false });
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, mode]);
}

/**
 * Before anything else at start (2026-12-08): lists the browser's database holds NEWER than localStorage brought
 * back — a save localStorage refused — replace them, so nothing registered since is lost at a restart.
 */
async function restoreLists(patch: (value: Partial<BuilderModel>) => void, alive: () => boolean): Promise<void> {
  const templates = loadTemplates();
  const lists = await restoreNewerLists({ templates, artboards: loadArtboards(new Set(templates.map((t) => t.id))) }).catch(() => null);
  if (lists !== null && alive() && !onDatabase()) patch(lists);
}

export function useBuilderBoot(patch: (value: Partial<BuilderModel>) => void, supported: boolean): BuilderBoot {
  const scanRefs = useRef<BuilderScanRefs>({ seq: { ...SCAN_IDLE } as ScanSeq, scanKey: { current: null } });
  const statusSeqRef = useRef(0);
  const setRoot = (root: DirHandleLike | null) => patch({ root, svgTexts: {} });
  const setDiscovery = (discovery: BuilderDiscovery | null) => patch({ discovery, svgTexts: {}, libraryRepo: null }); // a folder scan's result is read from the folder
  const setBusy = (busy: string | null) => patch({ busy });
  const say = (status: string, error = false) => { statusSeqRef.current += 1; patch({ status, statusSeq: statusSeqRef.current, error }); };
  useRestoredRoot({ scanRefs, setters: { setRoot, setDiscovery, setBusy, say }, patch, supported });
  useEffect(() => {
    let alive = true;
    void readGeminiKey().then((read: KeyRead) => { if (alive) patch({ key: keyInfoOf(read) }); })
      .catch(() => { if (alive) patch({ key: keyInfoOf({ key: null, source: "unreadable" }) }); });
    return () => { alive = false; };
  }, [patch]);
  return { scanRefs, setRoot, setDiscovery, setBusy, say };
}
