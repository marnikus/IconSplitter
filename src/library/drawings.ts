// drawings.ts — which drawing of each icon the database has now (2026-12-26, lib/stockupload/oldfiles.ts), as short marks:
// ~60 bytes an icon. Asked for when the tab is shown, and after a save only for the saved icons; on Folders not at all.
import { useEffect, useState } from "react";
import { savedIcons, type SavedIcon } from "../lib/library/client";
import type { Drawings } from "../lib/stockupload/oldfiles";
import { useLibraryMode } from "../state/librarymode";
import { loadBridgeConfig } from "../upload/configstore";
import { onLibraryChanged } from "./approvalsync";

const marksOf = (icons: ReadonlyMap<string, SavedIcon>): Array<[string, string]> => [...icons].flatMap(([id, icon]) => (icon.drawing === undefined ? [] : [[id, icon.drawing]]));

/** null = nothing is known. `on`: the tab is the one shown. */
export function useDrawings(on: boolean): Drawings | null {
  const mode = useLibraryMode(), [now, setNow] = useState<Drawings | null>(null);
  useEffect(() => { if (mode !== "database") setNow(null); }, [mode]);
  useEffect(() => {
    if (!on || mode !== "database") return undefined;
    let live = true;
    const ask = async (ids: readonly string[] | null) => {
      const got = await savedIcons(ids, loadBridgeConfig().url);
      if (live && got.ok) setNow((had) => new Map(ids === null || had === null ? marksOf(got.value) : [...had, ...marksOf(got.value)]));
    };
    void ask(null);
    const off = onLibraryChanged((news) => { if (news === "all") void ask(null); else if (news.saved.length > 0) void ask(news.saved); });
    return () => { live = false; off(); };
  }, [on, mode]);
  return now;
}
