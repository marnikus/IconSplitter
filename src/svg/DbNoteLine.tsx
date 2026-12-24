// DbNoteLine.tsx — the row's small note under its review badge (2026-12-24): "✓ In DB", "Not in DB", or "↻ Changed" since
// it was saved. For an approved row on 🗄 Database the last two are a click that saves the icon now; otherwise ✓ Approve
// does, and the note only says so. What went wrong is said in the note itself.
import { memo, useState } from "react";
import { saveApprovedIcon } from "../library/approvalsync";
import { useDbNote, type DbNote, type DbState } from "../library/dbnotes";
import { useLibraryMode } from "../state/librarymode";
import { SVG_HANDLE_KEY } from "../state/handlekeys";
import type { SvgRow } from "./types";

const WORDS: Record<DbState, string> = { in: "✓ In DB", out: "Not in DB", changed: "↻ Changed" };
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

function DbNoteLineView({ row }: { row: SvgRow }) {
  const note = useDbNote(row.source.id), database = useLibraryMode() === "database";
  const { busy, failed, save } = useSave(row);
  if (note === null) return null;
  const approved = row.review === "approved", testid = `svg-db-${row.source.id}`;
  if (note.state === "in") return <small className="svg-db-note in" data-testid={testid} title={WHAT.in(note)}>{WORDS.in}</small>;
  const title = WHAT[note.state](note) + howTo(approved, database);
  if (!approved || !database) return <span className={`svg-db-note ${note.state}`} data-testid={testid} title={title}>{WORDS[note.state]}</span>;
  const words = busy ? "Saving…" : failed !== null ? `Not saved — ${failed}` : `${WORDS[note.state]} · ${note.state === "changed" ? "save to DB" : "save"}`;
  return <button type="button" className={`svg-db-note ${note.state}`} data-testid={testid} title={title} disabled={busy} onClick={() => { void save(); }}>{words}</button>;
}

export default memo(DbNoteLineView);
