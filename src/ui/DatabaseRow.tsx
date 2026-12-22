// DatabaseRow.tsx — the line under a tab's folder controls while it works from
// the library database (2026-12-22, user: "it can not find the database… say
// where to find it"). In Database mode there is no folder, so the folder row's
// "full path not found yet — start the local helper" was wrong there: this row
// names the database's own file instead, and when the database holds nothing
// yet it says how to go on — with a folder, or by filling it.
import { useEffect, useState } from "react";
import type { DirHandleLike } from "../lib/fs";
import { libraryStatus, type LibraryStatus } from "../lib/library/client";
import { loadBridgeConfig } from "../upload/configstore";

const EMPTY_HELP = "Nothing is imported yet. To work from a folder press Open folder (the app switches to 📁 Folders); to fill the database, press 🗄 Import packages to database there.";

/** `root`: the tab's list of the database — a fresh one per scan, so the row asks again with every scan. */
export default function DatabaseRow({ root, items, testid }: { root: DirHandleLike | null; items: number; testid: string }) {
  const [status, setStatus] = useState<LibraryStatus | null>(null);
  useEffect(() => {
    let alive = true;
    void libraryStatus(loadBridgeConfig().url).then((s) => { if (alive) setStatus(s); });
    return () => { alive = false; };
  }, [root]);
  const help = status === null ? "" : !status.available ? `not available — ${status.reason ?? "unknown reason"}` : items === 0 ? `is empty. ${EMPTY_HELP}` : "";
  const path = status?.path ?? "Library database";
  return (
    <div className={`folder-path${help === "" ? "" : " warn"}`} data-testid={testid} title={help === "" ? path : `${path} — ${help}`}>
      <span className="folder-path-label">Database</span>
      <code>{path}</code>
      <em>{help}</em>
    </div>
  );
}
