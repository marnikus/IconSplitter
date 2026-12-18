// LibraryModeSwitch.tsx — the Folders / Database switch in the top bar
// (2026-12-18, user: "add a global switch to the top bar — database or folder
// system"; state/librarymode.ts, docs/current/sor/library-db.md). Folders is the
// method that always works. Database is offered only while the local helper
// answers with a database: a click asks it first, and a helper that is down or
// has none leaves the switch on Folders and says why (RULE 27: every click
// answers). A remembered Database choice is checked again at start.
import { useCallback, useEffect, useState } from "react";
import { libraryStatus, type LibraryStatus } from "../lib/library/client";
import { loadBridgeConfig } from "../upload/configstore";
import { setLibraryMode, useLibraryMode } from "../state/librarymode";
import { useLibraryApprovalSync } from "../library/approvalsync";
import { useLibraryDocSync } from "../library/docsync";
import LibraryHistoryDialog from "./LibraryHistoryDialog";

const holds = (s: LibraryStatus): string => {
  const c = s.counts;
  // stage 4 (docs/current/sor/library-db.md): the SVG builder and the Upload tab work from the database; the other tabs still read folders
  return `${c === undefined ? "Database ready" : `${c.icons} icons · ${c.templates} templates · ${c.artboards} artboards · ${c.packages ?? 0} packages`} — SVG builder and Upload read it; other tabs still read folders`;
};

/** Asks the helper; on "no" the app goes (or stays) on Folders. Answers the line to show. */
async function checkDatabase(): Promise<{ ok: boolean; note: string; path: string }> {
  const s = await libraryStatus(loadBridgeConfig().url);
  if (!s.available) { setLibraryMode("folder"); return { ok: false, note: `Database not available — ${s.reason ?? "unknown reason"}. Using folders.`, path: "" }; }
  return { ok: true, note: holds(s), path: s.path ?? "" };
}

export default function LibraryModeSwitch() {
  const mode = useLibraryMode();
  useLibraryDocSync(); // …and the upload history and site statuses are kept in step with it
  useLibraryApprovalSync(); // mounted once with the switch: in Database mode an approval (or its Undo) is followed into the database
  const [note, setNote] = useState<{ text: string; err: boolean; path: string } | null>(null);
  const toDatabase = useCallback(async () => {
    const got = await checkDatabase();
    if (got.ok) setLibraryMode("database");
    setNote({ text: got.note, err: !got.ok, path: got.path });
  }, []);
  // a remembered Database choice is only kept while the database still answers
  useEffect(() => { if (mode === "database") void toDatabase(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const toFolders = () => { setLibraryMode("folder"); setNote(null); };
  const [history, setHistory] = useState(false);
  return (
    <div className="library-mode" role="group" aria-label="Where the library lives" data-testid="library-mode" data-mode={mode}>
      <button type="button" className={`svg-btn tiny${mode === "folder" ? " primary" : ""}`} data-testid="library-mode-folder" aria-pressed={mode === "folder"}
        title="The app reads and writes the folders you open (the method it always used)" onClick={toFolders}>📁 Folders</button>
      <button type="button" className={`svg-btn tiny${mode === "database" ? " primary" : ""}`} data-testid="library-mode-database" aria-pressed={mode === "database"}
        title="Approved icons, templates and artboards are kept in one database file on this computer, owned by the local helper — no folder has to be re-opened"
        onClick={() => { void toDatabase(); }}>🗄 Database</button>
      {mode === "database" && <button type="button" className="svg-btn tiny library-history-open" data-testid="library-history-open"
        title="Every change saved to the database, newest first — with Revert to put one item back to how it was" onClick={() => setHistory(true)}>🕘 History</button>}
      {history && <LibraryHistoryDialog onClose={() => setHistory(false)} />}
      {note !== null && <span className={`library-mode-note${note.err ? " is-error" : ""}`} data-testid="library-mode-note" role="status" title={note.path}>{note.text}</span>}
    </div>
  );
}
