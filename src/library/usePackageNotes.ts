// usePackageNotes.ts — keeps the finished files' notes true (2026-12-25, packagenotes.ts): the database is asked when
// the tab is opened or come back to, when the top bar's switch turns, and when the database changes elsewhere — an
// approved or declined icon is no change of the finished files.
import { useEffect } from "react";
import { useLibraryMode } from "../state/librarymode";
import { onLibraryChanged } from "./approvalsync";
import { refreshPackages } from "./packagenotes";

/** `on`: the tab is the one shown and has rows to say it on. */
export function usePackageNotes(on: boolean): void {
  const mode = useLibraryMode();
  useEffect(() => {
    if (!on) return undefined;
    void refreshPackages();
    return onLibraryChanged((news) => { if (news === "all") void refreshPackages(); });
  }, [on, mode]);
}
