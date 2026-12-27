// LibraryDatabasesDialog.tsx — ⚙ Databases (2026-12-22, user: "add path for
// database so user can link it, say where to find it, how build new one and
// manage others"; docs/current/sor/library-db-manage.md). One window, open from
// Folders and from Database: where the database in use is and what it holds, how
// it is filled, a field to link a file by its path, a field to make a new one,
// and the other databases this computer has. Taking one off the list never
// deletes its file. A browser file picker does not give a page the full path,
// so linking is a pasted path (Explorer's "Copy as path" fits, quotes included).
import { useCallback, useEffect, useState } from "react";
import { switchDatabase } from "../library/switchdb";
import type { LibraryAnswer } from "../lib/library/client";
import { backupDatabase, createDatabaseFile, forgetDatabaseFile, linkDatabaseFile, listDatabases, type LibraryDatabase, type LibraryDatabases } from "../lib/library/databases";
import { loadBridgeConfig } from "../upload/configstore";
import LibraryFilesSection from "./LibraryFilesSection";
import { openInExplorer } from "./locate";

type Note = { text: string; err: boolean } | null;
const base = (): string => loadBridgeConfig().url;
const folderOf = (file: string): string => file.replace(/[\\/][^\\/]*$/, "");
const sizeOf = (bytes: number): string => (bytes < 1_048_576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1_048_576).toFixed(1)} MB`);

function holdsOf(d: LibraryDatabase): string {
  const c = d.counts;
  if (c === null) return d.reason ?? "cannot be read";
  const packages = c.packages ?? 0;
  if (c.icons + c.templates + c.artboards + packages === 0) return `empty · ${sizeOf(d.bytes)}`;
  return `${c.icons} icons · ${c.templates} templates · ${c.artboards} artboards · ${packages} packages · ${sizeOf(d.bytes)}`;
}

const shown = async (d: LibraryDatabase): Promise<Note> => {
  const failed = await openInExplorer(folderOf(d.path), d.path);
  return failed === null ? { text: `Opened in Explorer: ${d.path}`, err: false } : { text: `Not opened — ${failed}`, err: true };
};
const backedUp = async (): Promise<Note> => {
  const got = await backupDatabase(base());
  return got.ok ? { text: `Back-up saved: ${got.value.file}`, err: false } : { text: `No back-up was made — ${got.reason}`, err: true };
};

/** The list, and everything the window does; one action at a time, each with its answer said. */
function useDatabases() {
  const [list, setList] = useState<LibraryDatabases | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  const act = useCallback(async (work: () => Promise<LibraryAnswer<LibraryDatabases>>, done: (l: LibraryDatabases) => string): Promise<boolean> => {
    setBusy(true);
    const got = await work();
    setBusy(false);
    if (got.ok) setList(got.value);
    const said = got.ok ? done(got.value) : got.reason;
    setNote(said === "" ? null : { text: said, err: !got.ok });
    return got.ok;
  }, []);
  useEffect(() => { void act(() => listDatabases(base()), () => ""); }, [act]);
  const nowOn = (l: LibraryDatabases) => `Now using “${l.databases.find((d) => d.current)?.name ?? l.current}” — ${l.current}`;
  return {
    list, note, busy,
    link: (path: string) => act(() => switchDatabase(() => linkDatabaseFile(path, base())), nowOn),
    create: (name: string) => act(() => switchDatabase(() => createDatabaseFile(name, base())), nowOn),
    forget: (d: LibraryDatabase) => act(() => forgetDatabaseFile(d.path, base()), () => `“${d.name}” is off the list — its file was not deleted: ${d.path}`),
    show: async (d: LibraryDatabase) => setNote(await shown(d)),
    backup: async () => { setBusy(true); setNote(await backedUp()); setBusy(false); },
  };
}
type Api = ReturnType<typeof useDatabases>;

function CurrentDatabase({ d, pinned, api }: { d: LibraryDatabase; pinned: boolean; api: Api }) {
  return <section className="library-db-current" data-testid="library-db-current">
    <span className="folder-path-label">In use now</span>
    <code>{d.path}</code>
    <span className={`library-db-holds${d.counts === null ? " is-error" : ""}`}>{holdsOf(d)}</span>
    {pinned && <span className="library-db-holds">The helper was started with its own database file (--library) — it takes that one again at its next start.</span>}
    <div className="library-db-actions">
      <button type="button" className="svg-btn tiny" data-testid="library-db-show" disabled={!d.exists} onClick={() => { void api.show(d); }}>📂 Show in Explorer</button>
      <button type="button" className="svg-btn tiny" data-testid="library-db-backup" disabled={api.busy || d.counts === null}
        title="Saves one complete copy into the “backups” folder beside the database. Copying the .sqlite file by hand while the helper runs can miss the newest changes."
        onClick={() => { void api.backup(); }}>💾 Back up now</button>
    </div>
  </section>;
}

/** What a database is filled with, and from where — an empty one is not an error. */
function FillHelp() {
  return <details className="library-db-help" data-testid="library-db-help" open>
    <summary>How to fill a database</summary>
    <ol>
      <li>On <b>📁 Folders</b>, <b>SVG builder</b>: <b>🗄 Import templates and artboards to database</b>. It saves no icons.</li>
      <li>On <b>📁 Folders</b>, <b>Upload</b>: Open folder, wait for the scan, then <b>🗄 Import packages to database</b> — exported packages.</li>
      <li>Switch to <b>🗄 Database</b> at the top.</li>
      <li><b>Generate SVG</b>: Open folder, select the approved icons and press <b>✓ Approve</b> — each approved icon is saved, new ones by themselves from then on.</li>
    </ol>
    <p>Settings, presets, templates and histories are saved in the database in use by themselves, on 📁 Folders too; the switch only says where the icons come from. Keep a database out of Google Drive, OneDrive or other synced folders — the sync can lock or damage it; put back-ups there instead.</p>
  </details>;
}

interface PathFormProps { id: string; button: string; label: string; hint: string; busy: boolean; onSubmit: (text: string) => Promise<boolean> }

function PathForm({ id, button, label, hint, busy, onSubmit }: PathFormProps) {
  const [text, setText] = useState("");
  const submit = async () => { if (await onSubmit(text)) setText(""); };
  return <form className="library-db-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
    <label htmlFor={`library-db-${id}`}>{label}</label>
    <input id={`library-db-${id}`} className="svg-input" data-testid={`library-db-${id}`} value={text} placeholder={hint} spellCheck={false} onChange={(e) => setText(e.target.value)} />
    <button type="button" className="svg-btn" data-testid={id === "new-name" ? "library-db-create" : "library-db-link"} disabled={busy || text.trim() === ""} onClick={() => { void submit(); }}>{button}</button>
  </form>;
}

function OtherDatabase({ d, k, inAppFolder, api }: { d: LibraryDatabase; k: number; inAppFolder: boolean; api: Api }) {
  return <li className="library-db-row" data-testid={`library-db-row-${k}`}>
    <span className="library-db-name"><b>{d.name}</b><code title={d.path}>{d.path}</code></span>
    <span className={`library-db-holds${d.counts === null ? " is-error" : ""}`}>{holdsOf(d)}{d.modifiedAt === null ? "" : ` · changed ${new Date(d.modifiedAt).toLocaleDateString()}`}</span>
    <button type="button" className="svg-btn tiny primary" data-testid={`library-db-use-${k}`} disabled={api.busy || d.counts === null} onClick={() => { void api.link(d.path); }}>Use</button>
    <button type="button" className="svg-btn tiny" data-testid={`library-db-show-${k}`} disabled={!d.exists} onClick={() => { void api.show(d); }}>📂 Show</button>
    {!inAppFolder && <button type="button" className="svg-btn tiny" data-testid={`library-db-forget-${k}`} disabled={api.busy}
      title="Takes it off this list — the file stays where it is" onClick={() => { void api.forget(d); }}>✕ Off the list</button>}
  </li>;
}

function DatabaseList({ list, api }: { list: LibraryDatabases; api: Api }) {
  const inUse = list.databases.find((d) => d.current);
  return <>
    {inUse !== undefined && <CurrentDatabase d={inUse} pinned={list.pinned} api={api} />}
    <LibraryFilesSection />
    <FillHelp />
    <PathForm id="link-path" button="Link" label="Link a database" hint="Paste its full path — in Explorer: Shift + right-click the file, Copy as path" busy={api.busy} onSubmit={api.link} />
    <PathForm id="new-name" button="Create" label="New database" hint={`A name (it goes to ${list.folder}) or a full path ending in .sqlite`} busy={api.busy} onSubmit={api.create} />
    <h3 className="library-db-title">Other databases</h3>
    {list.databases.length < 2 ? <p className="svg-empty" data-testid="library-db-none">None yet. Databases in {list.folder} are listed by themselves; others appear here once linked.</p>
      : <ol className="library-db-list">{list.databases.map((d, k) => (d.current ? null : <OtherDatabase key={d.path} d={d} k={k} inAppFolder={folderOf(d.path) === list.folder} api={api} />))}</ol>}
  </>;
}

export default function LibraryDatabasesDialog({ onClose }: { onClose: () => void }) {
  const api = useDatabases();
  return <div className="svg-backdrop library-layer" data-testid="library-databases" onClick={onClose}>
    <section className="svg-modal library-history" role="dialog" aria-modal="true" aria-label="Databases" onClick={(e) => e.stopPropagation()}>
      <header className="svg-modal-head"><h2>Databases</h2>
        <button type="button" className="svg-btn tiny" data-testid="library-databases-close" onClick={onClose}>Close</button></header>
      <div className="library-db-body">
        {api.note !== null && <p className={`library-mode-note library-history-note${api.note.err ? " is-error" : ""}`} data-testid="library-db-note" role="status">{api.note.text}</p>}
        {api.list !== null ? <DatabaseList list={api.list} api={api} /> : api.note === null && <p className="svg-empty">Looking for the databases…</p>}
      </div>
    </section>
  </div>;
}
