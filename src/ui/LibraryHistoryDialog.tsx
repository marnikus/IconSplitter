// LibraryHistoryDialog.tsx — the database's change history on screen
// (2026-12-18, user: "Yes, want it"; docs/current/sor/library-db.md "History").
// The library database writes one line for every item a save really changed
// (tools/bridge/library/journal.mjs). This window lists those lines, newest
// first — when, what kind of item, its name, what happened — and Revert puts
// that ONE item back to how it was before that change. A revert is a change
// too: it appears as a new line, so it can be reverted (redo). After a revert
// the open tabs are told (the builder and the Upload tab reload from the
// database) and the upload records are taken again.
import { useCallback, useEffect, useState } from "react";
import { announceLibraryChanged } from "../library/approvalsync";
import { pullLibraryDocs } from "../library/docsync";
import { listChanges, revertChange, type LibraryChange } from "../lib/library/client";
import { loadBridgeConfig } from "../upload/configstore";

const KIND: Record<string, string> = { icon: "Icon", template: "Template", artboard: "Artboard", package: "Exported package", document: "Upload records", group: "Group", "group-move": "Icons moved to group", "icon-part": "Icon version or picture", "icon-twins": "Double icons" };
const DOCS: Record<string, string> = { "iconSplitter.stockUpload.batches.v1": "Upload history", "iconSplitter.stockUpload.history.v1": "Site statuses" };

const nameOf = (c: LibraryChange): string => DOCS[c.id] ?? (c.name === "" ? c.id : c.name);
const whenOf = (iso: string): string => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(); };

type Note = { text: string; err: boolean } | null;

/** The journal's lines and the two things done with them: load again, revert one. */
function useChanges() {
  const [changes, setChanges] = useState<LibraryChange[] | null>(null);
  const [note, setNote] = useState<Note>(null);
  const load = useCallback(async () => {
    const got = await listChanges(200, loadBridgeConfig().url);
    if (got.ok) setChanges(got.value.changes);
    else { setChanges([]); setNote({ text: `The history could not be read — ${got.reason}`, err: true }); }
  }, []);
  const revert = useCallback(async (c: LibraryChange) => {
    const got = await revertChange(c.seq, loadBridgeConfig().url);
    if (!got.ok) { setNote({ text: `Not reverted — ${got.reason}`, err: true }); return; }
    setNote({ text: `${KIND[c.kind] ?? c.kind} “${nameOf(c)}” put back to how it was before that change`, err: false });
    announceLibraryChanged();
    void pullLibraryDocs();
    await load();
  }, [load]);
  useEffect(() => { void load(); }, [load]);
  return { changes, note, revert };
}

function ChangeRow({ c, onRevert }: { c: LibraryChange; onRevert: (c: LibraryChange) => void }) {
  return <li className="library-change" data-testid={`library-change-row-${c.seq}`}>
    <span className="library-change-when">{whenOf(c.at)}</span>
    <span className="library-change-kind">{KIND[c.kind] ?? c.kind}</span>
    <b className="library-change-name" title={c.id}>{nameOf(c)}</b>
    <span className={`library-change-op is-${c.op}`}>{c.op}</span>
    <button type="button" className="svg-btn tiny" data-testid={`library-change-revert-${c.seq}`}
      title="Put this one item back to how it was before this change. The revert appears as a new line, so it can be reverted too."
      onClick={() => onRevert(c)}>↩ Revert</button>
  </li>;
}

export default function LibraryHistoryDialog({ onClose }: { onClose: () => void }) {
  const { changes, note, revert } = useChanges();
  return <div className="svg-backdrop library-layer" data-testid="library-history" onClick={onClose}>
    <section className="svg-modal library-history" role="dialog" aria-modal="true" aria-label="Database history" onClick={(e) => e.stopPropagation()}>
      <header className="svg-modal-head"><h2>Database history</h2>
        <button type="button" className="svg-btn tiny" data-testid="library-history-close" onClick={onClose}>Close</button></header>
      <p className="library-history-help">Every change saved to the database, newest first. <b>Revert</b> puts that one item back to how it was before the change — it does not touch anything else, and the revert itself shows up here as a new line.</p>
      {note !== null && <p className={`library-mode-note library-history-note${note.err ? " is-error" : ""}`} data-testid="library-history-note" role="status">{note.text}</p>}
      {changes === null ? <p className="svg-empty">Reading the history…</p>
        : changes.length === 0 ? <p className="svg-empty" data-testid="library-history-empty">No changes are recorded yet.</p>
          : <ol className="library-history-list">{changes.map((c) => <ChangeRow key={c.seq} c={c} onRevert={(x) => { void revert(x); }} />)}</ol>}
    </section>
  </div>;
}
