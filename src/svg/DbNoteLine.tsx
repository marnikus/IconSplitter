// DbNoteLine.tsx — the row's small note under its review badge (2026-12-24): "✓ In DB", "Not in DB", or "↻ Changed" since
// it was saved. An approved icon changed here is saved again by itself (2026-12-26, src/library/autosave.ts): "saving",
// then "✓ Updated in DB". For an approved row on 🗄 Database that is not saved by itself the note is a click that saves it
// now; otherwise ✓ Approve does, and the note only says so. What went wrong is said in the note itself.
import { memo, useState } from "react";
import { saveApprovedIcon } from "../library/approvalsync";
import { useAutoSave, type AutoSave } from "../library/autosave";
import { DB_WORDS as WORDS, useDbNote, type DbNote, type DbState } from "../library/dbnotes";
import { useLibraryMode } from "../state/librarymode";
import { SVG_HANDLE_KEY } from "../state/handlekeys";
import type { SvgRow } from "./types";

const savedOn = (note: DbNote) => `v${note.version}, saved ${new Date(note.at).toLocaleString()}`;

const WHAT: Record<DbState, (note: DbNote) => string> = {
  in: (note) => `The database has this SVG: ${savedOn(note)}.`,
  out: () => "The database does not have this icon.",
  changed: (note) => `The icon changed since it was saved. The database still has ${savedOn(note)}.`,
};

function howTo(approved: boolean, database: boolean): string {
  if (!database) return " Switch the top bar to 🗄 Database, then save it here.";
  return approved ? " Click to save it now." : " ✓ Approve saves it.";
}

/** The save this row offers: only an approved icon, only on Database. */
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

function DbNoteLineView({ row }: { row: SvgRow }) {
  const note = useDbNote(row.source.id), auto = useAutoSave(row.source.id), database = useLibraryMode() === "database";
  const { busy, failed, save } = useSave(row);
  if (note === null) return null;
  const approved = row.review === "approved", testid = `svg-db-${row.source.id}`, can = approved && database;
  const said = savedWords(note, can ? auto : null);
  if (said !== null) return <small className={`svg-db-note ${note.state}`} data-testid={testid} title={said.title}>{said.words}</small>;
  const title = WHAT[note.state](note) + howTo(approved, database);
  if (!can) return <span className={`svg-db-note ${note.state}`} data-testid={testid} title={title}>{WORDS[note.state]}</span>;
  return <button type="button" className={`svg-db-note ${note.state}`} data-testid={testid} title={title} disabled={busy} onClick={() => { void save(); }}>{saveWords(note.state, auto, { busy, failed })}</button>;
}

export default memo(DbNoteLineView);
