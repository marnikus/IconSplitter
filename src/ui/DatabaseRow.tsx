// DatabaseRow.tsx — the line under a tab's folder controls while it works from
// the library database (2026-12-22, user: "it can not find the database… say
// where to find it"). In Database mode there is no folder, so the folder row's
// "full path not found yet — start the local helper" was wrong there: this row
// names the database's own file instead, and when the database holds nothing
// yet it says how to go on — with a folder, or by filling it. Every tab that
// works from the database has it (2026-12-28).
import { useEffect, useState } from "react";
import { libraryStatus, type LibraryStatus } from "../lib/library/client";
import { loadBridgeConfig } from "../upload/configstore";

const EMPTY_HELP = "To work from a folder choose 📁 Folders in the top bar. What you approve there is saved here by itself; Upload copies older finished files with 🗄 Import packages to database.";

/** `turn`: another one for each reading of the database, so the row asks again with it. */
export default function DatabaseRow({ turn, items, testid }: { turn: unknown; items: number; testid: string }) {
  const [status, setStatus] = useState<LibraryStatus | null>(null);
  useEffect(() => {
    let alive = true;
    void libraryStatus(loadBridgeConfig().url).then((s) => { if (alive) setStatus(s); });
    return () => { alive = false; };
  }, [turn]);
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
