// EditReturn.tsx — the line above the page while an item is edited from a list (2026-12-28, state/editvisit.ts): ← back to
// that list, and what is open. Always in view; nothing on the other tabs.
import type { TabId } from "../lib/session";
import { goBack, stayHere, useEditVisit, type EditVisit } from "../state/editvisit";
import { useLibraryMode } from "../state/librarymode";

const MISSING: Record<EditVisit["to"], string> = {
  generateSvg: "is not in the folder that is open here — open the folder it was made in",
  svgBuilder: "is not in the SVG builder any more — only its finished files are left",
};

/** An icon on 🗄 Database: there is no folder to open (2026-12-28). */
const inDatabase = { missing: "is not in the database — an icon comes into it with ✓ Approve on 📁 Folders", closed: "cannot be shown: the database does not answer. It is asked again by itself" };

function notShown({ to, name }: EditVisit, state: "missing" | "closed", database: boolean): string {
  if (database && to === "generateSvg") return `“${name}” ${inDatabase[state]}`;
  return state === "missing" ? `“${name}” ${MISSING[to]}` : `Open the folder of “${name}” here first: 📂 Open folder, or 🔓 Restore access`;
}

function wordsOf(visit: EditVisit, database: boolean): string {
  const { to, name, state } = visit;
  if (state === "missing" || state === "closed") return notShown(visit, state, database);
  if (state === "opening") return `Opening “${name}”…`;
  if (state === "by-hand") return `✎ “${name}” — Automatic save is off: ✓ Save artboard before you go back`;
  if (to === "generateSvg") return `✎ “${name}” — only this icon is shown`;
  return `✎ “${name}” — ${database ? "a change goes into its finished files when you go back" : "⇪ Export package makes its files again"}`;
}

export default function EditReturn({ labelOf }: { labelOf: (tab: TabId) => string }) {
  const visit = useEditVisit(), database = useLibraryMode() === "database";
  if (visit === null) return null;
  const icons = visit.to === "generateSvg", back = labelOf(visit.from);
  return (
    <div className="edit-return flex items-center gap-3 border-b border-white/10 bg-slate-900/60 px-4 py-1.5" data-testid="edit-return-line">
      <button type="button" className="svg-btn tiny primary" data-testid="edit-return" title={`Back to the list in ${back}, as you left it`} onClick={goBack}>← {back}</button>
      <span className={visit.state === "missing" || visit.state === "closed" ? "text-sm text-amber-300" : "text-sm text-slate-300"} data-testid="edit-return-text" role="status">{wordsOf(visit, database)}</span>
      <button type="button" className="svg-btn tiny ml-auto" data-testid="edit-return-stay" onClick={stayHere}
        title={icons ? "Stay here, with the whole list" : "Stay here and hide this line"}>{icons ? "Show all icons" : "✕"}</button>
    </div>
  );
}
