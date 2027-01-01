// LeaveDialog.tsx — what the edit window says about work that is not saved: the question before it is left behind, and the
// line that tells what Ctrl+Z took back beyond the window's own changes (editpast.ts).
import type { EditPast } from "./editpast";

/** Asked before unsaved changes are left behind: on the way to another SVG, or (`closing`, Esc) out of the edit mode. */
export default function LeaveDialog({ testid, closing, onAnswer }: { testid: string; closing: boolean; onAnswer: (c: "save" | "discard" | "stay") => void }) {
  const then = closing ? "leave" : "go";
  return (
    <div className="svg-edit-leave" role="alertdialog" aria-label="Unsaved changes" data-testid={`${testid}-leave`}>
      <p>This artboard has unsaved changes.</p>
      <button type="button" className="svg-btn primary" data-testid={`${testid}-leave-save`} onClick={() => onAnswer("save")}>Save and {then} (Enter)</button>
      <button type="button" className="svg-btn danger" data-testid={`${testid}-leave-discard`} onClick={() => onAnswer("discard")}>Discard and {then}</button>
      <button type="button" className="svg-btn" data-testid={`${testid}-leave-stay`} onClick={() => onAnswer("stay")}>Stay (Esc)</button>
    </div>
  );
}

/** What was undone outside the window's own changes, or that there is nothing more. */
export function PastNote({ testid, past }: { testid: string; past?: EditPast }) {
  return past === undefined || past.note === "" ? null : <span className="svg-edit-cutnote" role="status" data-testid={`${testid}-past-note`}>{past.note}</span>;
}
