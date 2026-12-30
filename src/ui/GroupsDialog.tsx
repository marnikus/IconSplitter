// GroupsDialog.tsx — make, rename and remove the database's groups (2026-12-30, docs/current/sor/library-db-groups.md).
// Removing a group moves its icons to Ungrouped, at once; no icon is removed, and Undo brings the group back with its icons.
// Ungrouped itself is listed, and cannot be changed.
// Handles: `groups-dialog`, `groups-new-name`, `groups-new`, `groups-row-<id>`, `groups-rename-<id>`, `groups-name-<id>`,
// `groups-save-<id>`, `groups-remove-<id>`, `groups-note`, `groups-close`.
import { useState } from "react";
import { useOptionalHistory } from "../state/HistoryProvider";
import { UNGROUPED_ID, type LibraryGroup } from "../lib/library/groups";
import { addGroup, dropGroup, renameGroupTo, useGroups, type GroupOutcome } from "../library/groupstore";

type Say = (out: GroupOutcome) => void;

function NewGroup({ say }: { say: Say }) {
  const [name, setName] = useState("");
  const make = async () => { const out = await addGroup(name); say(out); if (out.ok) setName(""); };
  return <form className="groups-new" onSubmit={(e) => { e.preventDefault(); void make(); }}>
    <input className="svg-input" data-testid="groups-new-name" placeholder="New group name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
    <button type="submit" className="svg-btn" data-testid="groups-new">＋ New group</button>
  </form>;
}

function GroupRow({ g, say }: { g: LibraryGroup; say: Say }) {
  const [editing, setEditing] = useState<string | null>(null), fixed = g.id === UNGROUPED_ID;
  const save = async () => { const out = await renameGroupTo(g.id, editing ?? g.name); say(out); if (out.ok) setEditing(null); };
  return <li className="groups-row" data-testid={`groups-row-${g.id}`}>
    {editing === null ? <b className="groups-name">{g.name}</b>
      : <input className="svg-input" data-testid={`groups-name-${g.id}`} value={editing} maxLength={80} autoFocus onChange={(e) => setEditing(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") void save(); if (e.key === "Escape") setEditing(null); }} />}
    <span className="groups-count">{g.count.toLocaleString("en-US")} icon(s)</span>
    {fixed ? <span className="groups-fixed" title="Icons in no group are here. It cannot be renamed or removed.">always there</span> : <>
      {editing === null ? <button type="button" className="svg-btn tiny" data-testid={`groups-rename-${g.id}`} onClick={() => setEditing(g.name)}>✎ Rename</button>
        : <button type="button" className="svg-btn tiny" data-testid={`groups-save-${g.id}`} onClick={() => { void save(); }}>✓ Save</button>}
      <button type="button" className="svg-btn tiny" data-testid={`groups-remove-${g.id}`} title="Its icons go to Ungrouped; no icon is removed. Undo brings the group back" onClick={() => { void dropGroup(g.id, g.name).then(say); }}>🗑 Remove</button>
    </>}
  </li>;
}

export default function GroupsDialog({ onClose }: { onClose: () => void }) {
  const groups = useGroups(), hist = useOptionalHistory(), [note, setNote] = useState<GroupOutcome | null>(null);
  const say = (out: GroupOutcome) => { if (out.entry !== undefined) hist?.push(out.entry); setNote(out); };
  return <div className="svg-backdrop library-layer" data-testid="groups-dialog" onClick={onClose}>
    <section className="svg-modal library-history" role="dialog" aria-modal="true" aria-label="Groups" onClick={(e) => e.stopPropagation()}>
      <header className="svg-modal-head"><h2>Groups</h2>
        <button type="button" className="svg-btn tiny" data-testid="groups-close" onClick={onClose}>Close</button></header>
      <p className="library-history-help">Every icon of the database is in one group. A group is only a name in the database. A new icon of a style joins the group of its base icon; other new icons are Ungrouped. Removing a group moves its icons to <b>Ungrouped</b>; Undo brings it back.</p>
      <NewGroup say={say} />
      {note !== null && <p className={`library-mode-note library-history-note${note.ok ? "" : " is-error"}`} data-testid="groups-note" role="status">{note.text}</p>}
      {groups.length === 0 ? <p className="svg-empty">Reading the groups…</p>
        : <ul className="library-history-list groups-list">{groups.map((g) => <GroupRow key={g.id} g={g} say={say} />)}</ul>}
    </section>
  </div>;
}
