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
import { libraryMode, libraryModeReason, setLibraryMode, useLibraryMode } from "../state/librarymode";
import { onLibraryChanged, useLibraryApprovalSync } from "../library/approvalsync";
import { useKeptArtboards } from "../svgBuilder/keptartboards";
import { useLibraryDocSync } from "../library/docsync";
import { onPackagesArrived } from "../library/packagenotes";
import LibraryHistoryDialog from "./LibraryHistoryDialog";
import LibraryDatabasesDialog from "./LibraryDatabasesDialog";

const holds = (s: LibraryStatus): string => {
  const c = s.counts;
  if (c !== undefined && c.icons + c.templates + c.artboards + (c.packages ?? 0) === 0) return "The database is empty — open a folder to work from it, or import into the database first (⚙ Databases says how)";
  // stage 4 (docs/current/sor/library-db.md): the SVG builder and the Upload tab work from the database, SVG to upload with ☑ Only from the database (2026-12-26); the other tabs read folders
  return `${c === undefined ? "Database ready" : `${c.icons} icons · ${c.templates} templates · ${c.artboards} artboards · ${c.packages ?? 0} packages`} — SVG builder and Upload read it, SVG to upload with ☑ Only from the database; other tabs still read folders`;
};

/** Asks the helper; on "no" the app goes (or stays) on Folders. Answers the line to show; null = the choice was changed while a kept one was checked. */
async function checkDatabase(kept: boolean): Promise<{ ok: boolean; note: string; path: string } | null> {
  const s = await libraryStatus(loadBridgeConfig().url);
  if (kept && libraryMode() !== "database") return null;
  if (!s.available) { setLibraryMode("folder"); return { ok: false, note: `Database not available — ${s.reason ?? "unknown reason"}. Using folders.`, path: s.path ?? "" }; }
  return { ok: true, note: holds(s), path: s.path ?? "" };
}

interface Note { text: string; err: boolean; path: string }

/** `moved`: the app went to Folders by itself (a folder was opened) — that is said, and what the database held no longer is. */
function ModeNote({ note, moved }: { note: Note | null; moved: string }) {
  const shown = moved !== "" ? { text: moved, err: false, path: "" } : note;
  if (shown === null) return null;
  return <span className={`library-mode-note${shown.err ? " is-error" : ""}`} data-testid="library-mode-note" role="status"
    title={shown.path === "" ? shown.text : shown.path}>{shown.text}</span>;
}

/** ⚙ Databases (always) and 🕘 History (on Database), each opening its window. */
function LibraryWindows({ history }: { history: boolean }) {
  const [open, setOpen] = useState<"databases" | "history" | null>(null);
  const close = () => setOpen(null);
  return <>
    <button type="button" className="svg-btn tiny library-history-open" data-testid="library-databases-open"
      title="Where the database is, link another one, make a new one, back up" onClick={() => setOpen("databases")}>⚙ Databases</button>
    {history && <button type="button" className="svg-btn tiny" data-testid="library-history-open"
      title="Every change saved to the database, newest first — with Revert to put one item back to how it was" onClick={() => setOpen("history")}>🕘 History</button>}
    {open === "databases" && <LibraryDatabasesDialog onClose={close} />}
    {open === "history" && <LibraryHistoryDialog onClose={close} />}
  </>;
}

/** The counts follow what the database gets — and another database chosen in ⚙ Databases. */
function useCounts(on: boolean, setNote: (note: Note) => void): void {
  useEffect(() => {
    if (!on) return undefined;
    const count = () => { void libraryStatus(loadBridgeConfig().url).then((s) => { if (s.available && libraryMode() === "database") setNote({ text: holds(s), err: false, path: s.path ?? "" }); }); };
    const offs = [onLibraryChanged(count), onPackagesArrived(count)]; // finished files too: an export or 🗄 Save to DB (2026-12-25)
    return () => { for (const off of offs) off(); };
  }, [on, setNote]);
}

export default function LibraryModeSwitch() {
  const mode = useLibraryMode();
  useLibraryDocSync(); // …and the upload history and site statuses are kept in step with it
  useKeptArtboards(); // a deleted icon is noted on its artboards, also before the builder is opened (2026-12-26)
  useLibraryApprovalSync(); // mounted once with the switch: in Database mode an approval (or its Undo) is followed into the database
  const [note, setNote] = useState<Note | null>(null);
  const toDatabase = useCallback(async (kept = false) => {
    const got = await checkDatabase(kept);
    if (got === null) return;
    if (got.ok) setLibraryMode("database");
    setNote({ text: got.note, err: !got.ok, path: got.path });
  }, []);
  // a remembered Database choice is only kept while the database still answers
  useEffect(() => { if (mode === "database") void toDatabase(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const toFolders = () => { setLibraryMode("folder"); setNote(null); };
  useCounts(mode === "database", setNote);
  return (
    <div className="library-mode" role="group" aria-label="Where the library lives" data-testid="library-mode" data-mode={mode}>
      <button type="button" className={`svg-btn tiny${mode === "folder" ? " primary" : ""}`} data-testid="library-mode-folder" aria-pressed={mode === "folder"}
        title="The app reads and writes the folders you open (the method it always used)" onClick={toFolders}>📁 Folders</button>
      <button type="button" className={`svg-btn tiny${mode === "database" ? " primary" : ""}`} data-testid="library-mode-database" aria-pressed={mode === "database"}
        title="Approved icons, templates and artboards are kept in one database file on this computer, owned by the local helper — no folder has to be re-opened"
        onClick={() => { void toDatabase(); }}>🗄 Database</button>
      <LibraryWindows history={mode === "database"} />
      <ModeNote note={note} moved={mode === "folder" ? libraryModeReason() : ""} />
    </div>
  );
}
