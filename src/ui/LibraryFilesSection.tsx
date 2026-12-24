// LibraryFilesSection.tsx — in ⚙ Databases: the folders whose JSON files are kept in the
// database, and "Put back" for files that were lost (2026-12-24, docs/current/sor/state-files.md).
import { useCallback, useEffect, useState } from "react";
import { keptFiles, restoreFiles, type KeptRoot } from "../lib/library/files";
import type { LibraryAnswer } from "../lib/library/client";
import { currentDatabase, databaseUrl } from "../state/dbstate";

const LOOK_MS = 3000;
const count = (n: number): string => `${n} file${n === 1 ? "" : "s"}`;

function stateOf(r: KeptRoot): string {
  const gone = r.gone > 0 ? ` · ${count(r.gone)} of removed folders kept too` : "";
  if (r.note !== null) return `${count(r.files)}${gone} · ${r.note}`;
  return r.checkedAt === null ? "being looked through…" : `${count(r.files)}${gone} · all of them kept, a change follows within a second`;
}

function Row({ r, k, busy, putBack }: { r: KeptRoot; k: number; busy: boolean; putBack: (r: KeptRoot) => void }) {
  return <li className="library-db-row" data-testid={`library-files-row-${k}`}>
    <span className="library-db-name"><code title={r.root}>{r.root}</code></span>
    <span className={`library-db-holds${r.note === null ? "" : " is-error"}`}>{stateOf(r)}</span>
    {r.missing > 0 && <button type="button" className="svg-btn tiny primary" data-testid={`library-files-restore-${k}`} disabled={busy}
      title="Writes the files that are missing in their folders, as they were last. A file that is there is not touched." onClick={() => putBack(r)}>Put {count(r.missing)} back</button>}
  </li>;
}

/** The list, looked at again while the window is open: a first look takes some seconds. */
function useKeptFolders(lookMs: number) {
  const [roots, setRoots] = useState<KeptRoot[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const take = useCallback((got: LibraryAnswer<{ roots: KeptRoot[] }>) => { if (got.ok) setRoots(got.value.roots); }, []);
  useEffect(() => {
    if (currentDatabase() === null) return undefined;
    let open = true;
    const look = () => { void keptFiles(databaseUrl()).then((got) => { if (open) take(got); }); };
    look();
    const timer = setInterval(look, lookMs);
    return () => { open = false; clearInterval(timer); };
  }, [lookMs, take]);
  const putBack = async (r: KeptRoot) => {
    setBusy(true);
    const got = await restoreFiles(r.root, databaseUrl());
    setBusy(false);
    setNote(got.ok ? `${count(got.value.restored)} ${got.value.restored === 1 ? "was" : "were"} put back in ${r.root}` : `Nothing was put back — ${got.reason}`);
    take(got);
  };
  return { roots, note, busy, putBack };
}

export default function LibraryFilesSection({ lookMs = LOOK_MS }: { lookMs?: number }) {
  const { roots, note, busy, putBack } = useKeptFolders(lookMs);
  if (roots.length === 0) return null;
  return <section data-testid="library-files">
    <h3 className="library-db-title">JSON files of your folders, kept in this database</h3>
    {note !== "" && <p className="library-mode-note library-history-note" data-testid="library-files-note" role="status">{note}</p>}
    <ol className="library-db-list">{roots.map((r, k) => <Row key={r.root} r={r} k={k} busy={busy} putBack={(one) => { void putBack(one); }} />)}</ol>
  </section>;
}
