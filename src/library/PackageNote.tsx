// PackageNote.tsx — "✓ In DB", "Not in DB" or "↻ Changed" for an item's finished files (SVG + EPS), and the click that
// saves them (2026-12-25, docs/current/sor/library-save-to-db.md). The rows of SVG to upload and the builder's artboard
// rows show it; the words are the ones of Generate SVG's note (svg/DbNoteLine.tsx), which is about the drawing itself.
import { DB_WORDS, type DbState } from "./dbnotes";
import { useSaveWork, type SavedPackage } from "./packagenotes";

/** "no-eps": the database has the item's SVG without its EPS. */
export type PackageState = DbState | "no-eps";

const WORDS: Record<PackageState, string> = { ...DB_WORDS, "no-eps": "↻ No EPS" };
const HOW = " Click to save them now, without exporting. No JPG or PNG is stored: it is drawn when it is needed.";
const on = (saved: SavedPackage | null | undefined) => new Date(saved?.at ?? "").toLocaleString();

function titleOf(state: PackageState, saved: SavedPackage | null | undefined): string {
  if (state === "in") return `The database has the finished files (SVG + EPS) as they are now, saved ${on(saved)}.`;
  if (state === "out") return `The database does not have the finished files (SVG + EPS).${HOW}`;
  if (state === "no-eps") return `The database has the SVG without its EPS, saved ${on(saved)}.${HOW}`;
  return `Something changed since the files were saved ${on(saved)}: the drawing, the settings, the text or the name.${HOW}`;
}

/** What the click does now, or why the last one did not work. */
function wordsOf(state: PackageState, busy: boolean, failed: string | null): string {
  if (busy) return "Saving…";
  return failed !== null ? `Not saved — ${failed}` : `${WORDS[state]} · ${state === "out" ? "save" : "save to DB"}`;
}

export default function PackageNote(p: { id: string; testid: string; state: PackageState | null; saved: SavedPackage | null | undefined; onSave: () => void }) {
  const { busy, failed } = useSaveWork(p.id) ?? { busy: false, failed: null };
  if (p.state === null) return null;
  const title = titleOf(p.state, p.saved);
  if (p.state === "in" && !busy) return <small className="svg-db-note in" data-testid={p.testid} title={title}>{WORDS.in}</small>;
  return (
    <button type="button" className={`svg-db-note ${p.state === "out" ? "out" : "changed"}`} data-testid={p.testid} title={failed ?? title} disabled={busy}
      onClick={(e) => { e.stopPropagation(); p.onSave(); }}>{wordsOf(p.state, busy, failed)}</button>
  );
}
