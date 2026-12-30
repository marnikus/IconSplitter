// DbNoteLine.tsx — the row's small note under its review badge (2026-12-24): "✓ In DB", "Not in DB", or "↻ Changed" since
// it was saved. An approved icon changed here is saved again by itself (2026-12-26, src/library/autosave.ts): "saving",
// then "✓ Updated in DB". For an approved row that is not saved by itself the note is a click that saves it now; otherwise
// ✓ Approve does, and the note only says so. What went wrong is said in the note itself. The note is about files, so it
// is there on 📁 Folders (2026-12-28), and only while a database answers; on 🗄 Database see DatabaseRowNote.tsx.
import { memo, useState } from "react";
import { useApprovalWait, type ApprovalWait } from "../library/approvalretry";
import { saveApprovedIcon } from "../library/approvalsync";
import { useAutoSave, type AutoSave } from "../library/autosave";
import { DB_WORDS as WORDS, useDbNote, type DbNote, type DbState } from "../library/dbnotes";
import { SVG_HANDLE_KEY } from "../state/handlekeys";
import type { SvgRow } from "./types";

const savedOn = (note: DbNote) => `v${note.version}, saved ${new Date(note.at).toLocaleString()}`;

const WHAT: Record<DbState, (note: DbNote) => string> = {
  in: (note) => `The database has this SVG: ${savedOn(note)}.`,
  out: () => "The database does not have this icon.",
  changed: (note) => `The database has another drawing of this icon: ${savedOn(note)}.`,
};

const howTo = (approved: boolean): string => (approved ? " Click to save this file's drawing there." : " ✓ Approve saves this file's drawing there.");

/** The save this row offers: only an approved icon. */
function useSave(row: SvgRow) {
  const [state, setState] = useState<{ busy: boolean; failed: string | null }>({ busy: false, failed: null });
  const save = async () => {
    setState({ busy: true, failed: null });
    setState({ busy: false, failed: await saveApprovedIcon({ id: row.source.id, review: "approved", at: { handleKey: SVG_HANDLE_KEY, metaPath: row.source.metaPath } }) });
  };
  return { ...state, save };
}

/** What the button says: what went wrong, or what a click does. */
function saveWords(state: DbState, auto: AutoSave | null, own: { busy: boolean; failed: string | null }): string {
  if (own.busy) return "Saving…";
  if (own.failed !== null) return `Not saved — ${own.failed}`;
  if (auto?.state === "failed") return `${WORDS[state]} · not saved — ${auto.reason}`;
  return `${WORDS[state]} · ${state === "changed" ? "save to DB" : "save"}`;
}

/** Text only: the database has the icon, or an approved one is being saved by itself; null = there is something to do. */
function savedWords(note: DbNote, auto: AutoSave | null): { words: string; title: string } | null {
  if (note.state === "in") return { words: auto?.state === "updated" ? "✓ Updated in DB" : WORDS.in, title: WHAT.in(note) };
  const onItsWay = note.state === "changed" && auto !== null && auto.state !== "failed";
  return onItsWay ? { words: `${WORDS.changed} · saving to DB…`, title: `${WHAT.changed(note)} It is saved by itself in a moment.` } : null;
}

/**
 * A ✓ Approve the database did not take (2026-12-30, library/approvalretry.ts): said on the row also while no database
 * answers, tried again by itself; after the last try a click saves it.
 */
function WaitNote({ id, note, wait, save }: { id: string; note: DbNote | null; wait: ApprovalWait; save: () => void }) {
  const again = wait.state === "retrying";
  const title = `Your ✓ Approve is not in the database yet: ${wait.reason}. ${again ? "It is tried again by itself every 30 s — or click to save it now." : "Click to save it now."}`;
  return (
    <button type="button" className="svg-db-note out failed" data-testid={`svg-db-${id}`} title={title} onClick={save}>
      {`${note === null ? WORDS.out : WORDS[note.state]} · not saved — ${wait.reason}${again ? " · trying again" : ""}`}
    </button>
  );
}

function DbNoteLineView({ row }: { row: SvgRow }) {
  const note = useDbNote(row.source.id), auto = useAutoSave(row.source.id), wait = useApprovalWait(row.source.id);
  const { busy, failed, save } = useSave(row);
  const approved = row.review === "approved", testid = `svg-db-${row.source.id}`;
  if (approved && wait !== null && !busy && failed === null) return <WaitNote id={row.source.id} note={note} wait={wait} save={() => { void save(); }} />;
  if (note === null) return null;
  const said = savedWords(note, approved ? auto : null);
  if (said !== null) return <small className={`svg-db-note ${note.state}`} data-testid={testid} title={said.title}>{said.words}</small>;
  const title = WHAT[note.state](note) + howTo(approved);
  if (!approved) return <span className={`svg-db-note ${note.state}`} data-testid={testid} title={title}>{WORDS[note.state]}</span>;
  return <button type="button" className={`svg-db-note ${note.state}`} data-testid={testid} title={title} disabled={busy} onClick={() => { void save(); }}>{saveWords(note.state, auto, { busy, failed })}</button>;
}

export default memo(DbNoteLineView);
