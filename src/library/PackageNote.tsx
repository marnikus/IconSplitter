// PackageNote.tsx — "✓ In DB", "Not in DB" or "↻ Changed" for an item's finished files (SVG + EPS), and the click that
// saves them (2026-12-25, docs/current/sor/library-save-to-db.md). The rows of SVG to upload and the builder's artboard
// rows show it; the words are the ones of Generate SVG's note (svg/DbNoteLine.tsx), which is about the drawing itself.
import { DB_WORDS, type DbState } from "./dbnotes";
import { useSaveWork, type SavedPackage } from "./packagenotes";

/** "no-eps": the database has the item's SVG without its EPS. "follows": an icon was changed, the app makes the files again itself. "missing": an icon of the sheet was removed (2027-01-01). "saves": the user changed it, the app saves it itself (library-saves-itself.md). */
export type PackageState = DbState | "no-eps" | "making" | "follows" | "saves" | "missing";

const WORDS: Record<PackageState, string> = { ...DB_WORDS, "no-eps": "↻ No EPS", making: "↻ Saving by itself", follows: "↻ Updating by itself", saves: "↻ Saving by itself", missing: "✗ Missing icon · rebuild" };
const MAKING = "This icon is approved: its finished files (SVG + EPS) are made and saved by themselves. Nothing has to be done.";
const FOLLOWS = "An icon was changed: the finished files (SVG + EPS) are made again from its new drawing by themselves. Nothing has to be done.";
const SAVES = "Something was changed: the finished files (SVG + EPS) are made and saved again by themselves, a moment after the last change. Nothing has to be done.";
const MISSING = "An icon of this sheet was removed. Click to open the sheet, then click its red cell to put another icon there: its files are made again by themselves. Until then it goes to no stock.";
const HOW = " Click to save them now, without exporting. No JPG or PNG is stored: it is drawn when it is needed.";
const on = (saved: SavedPackage | null | undefined) => new Date(saved?.at ?? "").toLocaleString();

function titleOf(state: PackageState, saved: SavedPackage | null | undefined): string {
  if (state === "in") return `The database has the finished files (SVG + EPS) as they are now, saved ${on(saved)}.`;
  if (state === "making") return MAKING;
  if (state === "follows") return FOLLOWS;
  if (state === "saves") return SAVES;
  if (state === "missing") return MISSING;
  if (state === "out") return `The database does not have the finished files (SVG + EPS).${HOW}`;
  if (state === "no-eps") return `The database has the SVG without its EPS, saved ${on(saved)}.${HOW}`;
  return `Something changed since the files were saved ${on(saved)}: the drawing, the settings, the text or the name.${HOW}`;
}

/** Nothing to click: it is as it should be, or will be in a moment. */
const QUIET: Partial<Record<PackageState, string>> = { in: "in", making: "follows", follows: "follows", saves: "follows" };
const CLASS: Partial<Record<PackageState, string>> = { out: "out", missing: "failed missing" };

/** What the click does now, or why the last one did not work. */
function wordsOf(state: PackageState, busy: boolean, failed: string | null): string {
  if (busy) return "Saving…";
  if (failed !== null) return `Not saved — ${failed}`;
  return state === "missing" ? WORDS.missing : `${WORDS[state]} · ${state === "out" ? "save" : "save to DB"}`;
}

export default function PackageNote(p: { id: string; testid: string; state: PackageState | null; saved: SavedPackage | null | undefined; onSave: () => void;
  /** Why the app could not make the files by itself. */ why?: string;
  /** A sheet that misses an icon: opens it. */ onRebuild?: () => void }) {
  const { busy, failed } = useSaveWork(p.id) ?? { busy: false, failed: p.why ?? null };
  if (p.state === null) return null;
  const title = titleOf(p.state, p.saved), quiet = QUIET[p.state], click = p.state === "missing" ? p.onRebuild ?? p.onSave : p.onSave;
  if (quiet !== undefined && !busy) return <small className={`svg-db-note ${quiet}`} data-testid={p.testid} title={title}>{WORDS[p.state]}</small>;
  return (
    <button type="button" className={`svg-db-note ${CLASS[p.state] ?? "changed"}`} data-testid={p.testid} title={failed ?? title} disabled={busy}
      onClick={(e) => { e.stopPropagation(); click(); }}>{wordsOf(p.state, busy, failed)}</button>
  );
}
