// MoveToGroup.tsx — "Move to group…" for the checked icons on 🗄 Database (2026-12-30, docs/current/sor/library-db-groups.md).
// A menu of the groups and a new one by name; one request moves them all, and the result is said (`onDone`); Undo moves them back. The button
// says "Moving…" while it works. Handles: `<testid>`, `<testid>-menu`, `<testid>-to-<groupId>`, `<testid>-new-name`, `<testid>-new`.
import { useRef, useState } from "react";
import type { LibraryGroup } from "../lib/library/groups";
import { addGroup, moveIcons, useGroups, type GroupOutcome } from "../library/groupstore";
import { useOptionalHistory } from "../state/HistoryProvider";
import { useDismiss } from "./usedismiss";

type Props = { testid: string; ids: readonly string[]; onDone: (out: GroupOutcome) => void };

function NewAndMove({ testid, go }: { testid: string; go: (name: string) => void }) {
  const [name, setName] = useState("");
  return <form className="move-group-new" onSubmit={(e) => { e.preventDefault(); if (name.trim() !== "") go(name); }}>
    <input className="svg-input" data-testid={`${testid}-new-name`} placeholder="New group…" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
    <button type="submit" className="svg-btn tiny" data-testid={`${testid}-new`}>＋ Make and move</button>
  </form>;
}

function useMove({ ids, onDone }: Props, close: () => void) {
  const [busy, setBusy] = useState(false), hist = useOptionalHistory();
  const run = async (work: () => Promise<GroupOutcome>) => {
    setBusy(true); close();
    try { const out = await work(); if (out.entry !== undefined) hist?.push(out.entry); onDone(out); } finally { setBusy(false); }
  };
  const to = (g: LibraryGroup) => run(() => moveIcons(ids, g));
  const toNew = (name: string) => run(async () => {
    const made = await addGroup(name);
    return made.ok && made.id !== undefined ? moveIcons(ids, { id: made.id, name: made.name ?? name, count: 0 }) : made;
  });
  return { busy, to, toNew };
}

export default function MoveToGroup(p: Props) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement | null>(null), groups = useGroups();
  const close = useRef(() => setOpen(false)).current, m = useMove(p, close);
  useDismiss(box, open, close);
  return <div className="multi-select move-group" ref={box}>
    <button type="button" className="svg-btn" data-testid={p.testid} disabled={m.busy || p.ids.length === 0} aria-haspopup="menu" aria-expanded={open}
      title={p.ids.length === 0 ? "Check icons first" : `Move the ${p.ids.length} checked icon(s) into one group`} onClick={() => setOpen((o) => !o)}>
      {m.busy ? "Moving…" : `Move to group… (${p.ids.length})`}</button>
    {open && <div className="multi-select-menu" role="menu" data-testid={`${p.testid}-menu`}>
      {groups.map((g) => <button type="button" role="menuitem" className="multi-select-option" key={g.id} data-testid={`${p.testid}-to-${g.id}`}
        onClick={() => { void m.to(g); }}>{g.name} <span className="groups-count">({g.count.toLocaleString("en-US")})</span></button>)}
      <NewAndMove testid={p.testid} go={(name) => { void m.toNew(name); }} />
    </div>}
  </div>;
}
