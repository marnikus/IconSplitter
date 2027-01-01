// editpast.ts — what Ctrl+Z reaches in the edit window once the window's own changes are undone (2027-01-01, docs/current/
// sor/svg-edit-undo.md; user: "if an icon was modified and saved it is impossible to undo"). Two ways, never mixed up:
//  - a step made since the window was opened (save & next, decline & next): the app's own Undo, and the window goes back to
//    that icon;
//  - else this icon's drawing as it was before its last save: only SHOWN, Finish saves it as one new step.
// A step of another icon from before the window was opened is never undone behind it.

import { useRef, useState } from "react";
import { isRecord } from "../../lib/isrecord";
import type { HistoryEntry, Timeline } from "../../lib/history";
import { useOptionalHistory, useOptionalHistoryView } from "../../state/HistoryProvider";

const EDITS: ReadonlySet<string> = new Set(["svgEdit", "builderSvgEdit"]);
const HERE: ReadonlySet<string> = new Set([...EDITS, "svgReview"]);

/** The file's text on one side of an edit step — one file, or several of one run; null = the step is not about it. */
function textOf(side: unknown, svgPath: string): string | null {
  if (!isRecord(side)) return null;
  const files: unknown[] = Array.isArray(side.files) ? side.files : [side];
  const file = files.find((f) => isRecord(f) && f.svgPath === svgPath);
  return isRecord(file) && typeof file.markup === "string" ? file.markup : null;
}

/** The icon's drawings before its saves, the newest first: `text` is the file now, each step leads from one to the one before. */
export function earlierDrawings(past: Timeline, svgPath: string, text: string): string[] {
  const found: string[] = [];
  for (const e of past.entries.slice(0, past.index + 1).reverse()) {
    if (!EDITS.has(e.type) || textOf(e.after, svgPath) !== (found.at(-1) ?? text)) continue;
    const before = textOf(e.before, svgPath);
    if (before !== null) found.push(before);
  }
  return found;
}

/** The step the app's own Undo / Redo would take, when it is one icon's and was made since `since`. */
function stepHere(past: Timeline, since: number, dir: 1 | -1): HistoryEntry | null {
  const e = past.entries[dir === -1 ? past.index : past.index + 1];
  return e !== undefined && HERE.has(e.type) && e.ids.length === 1 && Date.parse(e.at) >= since ? e : null;
}

/** One opening of the window, over all icons it goes to. */
export interface EditOpening {
  since: number;
  /** Counts the app's own steps back and forth: each starts the window anew on its icon. */
  turn: number;
  note: string;
  /** The app took a step back or brought it again: said, and the window starts anew. */
  stepped: (note: string) => void;
  isOpen: () => boolean;
}

/** Kept by the host ABOVE the icon's own body, which is another one for every icon. */
export function useEditOpening(open: boolean): EditOpening {
  const kept = useRef({ open: false, since: 0 });
  if (kept.current.open !== open) kept.current = { open, since: Date.now() };
  const { since } = kept.current;
  const [said, setSaid] = useState({ turn: 0, note: "", since: 0 });
  return {
    since, turn: said.turn, note: said.since === since ? said.note : "",
    stepped: (note) => setSaid((s) => ({ turn: s.turn + 1, note, since })),
    isOpen: () => kept.current.open && kept.current.since === since,
  };
}

/** What the editor knows of it. */
export interface EditPast {
  /** The drawing shown is not the saved one: there is something to save, though nothing was edited. */
  unsaved: boolean;
  note: string;
  undo: () => void;
  redo: () => void;
}

interface PastArgs {
  svgPath: string;
  /** The file's text now; null while it is read. */
  file: string | null;
  /** What the window works on without it: the file as it was opened. */
  opened: string | null;
  opening: EditOpening;
  /** Opens this icon in the window. */
  open: (id: string) => void;
}

const AT_END = "Nothing earlier to undo for this icon";
const SHOWN = "An earlier drawing — Finish saves it, Ctrl+Shift+Z goes forward again";

/** For ONE opened icon (the body is keyed by it). `source`: the drawing for the artboard — an earlier one, or the file as opened. */
export function useEditPast(a: PastArgs): EditPast & { source: string | null } {
  const hist = useOptionalHistory(), view = useOptionalHistoryView();
  const [walk, setWalk] = useState<{ texts: string[]; at: number; note: string } | null>(null);
  const past: Timeline = view ?? { entries: [], index: -1 };
  /** The app's own Undo / Redo, when its step was made here; false = it was not. */
  const inApp = (dir: 1 | -1): boolean => {
    const step = (walk?.at ?? 0) === 0 ? stepHere(past, a.opening.since, dir) : null;
    if (step === null || hist === null) return false;
    void (dir === -1 ? hist.undo() : hist.redo()).then((ok) => {
      if (!ok || !a.opening.isOpen()) return;
      a.opening.stepped(`${dir === -1 ? "Undone" : "Done again"}: ${step.label}`);
      a.open(step.ids[0]);
    });
    return true;
  };
  const undo = () => {
    if (a.file === null || inApp(-1)) return;
    const texts = walk?.texts ?? [a.file, ...earlierDrawings(past, a.svgPath, a.file)], at = walk?.at ?? 0;
    setWalk(at + 1 < texts.length ? { texts, at: at + 1, note: SHOWN } : { texts, at, note: AT_END });
  };
  const redo = () => {
    if (walk !== null && walk.at > 0) setWalk({ ...walk, at: walk.at - 1, note: walk.at === 1 ? "" : SHOWN });
    else inApp(1);
  };
  const shown = walk === null ? null : walk.texts[walk.at];
  return { source: shown ?? a.opened, unsaved: shown !== null && a.file !== null && shown !== a.file, note: view?.error ?? walk?.note ?? a.opening.note, undo, redo };
}
