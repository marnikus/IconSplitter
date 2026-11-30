// useRowMoves.ts — the edit mode's way to the previous / next row and out
// (2026-11-06; own hook 2026-11-10): nothing changed → go at once; changes → ask
// Save / Discard / Stay; Ctrl+Shift+S saves, approves and goes; Ctrl+Shift+X
// discards, declines and goes; Finish hands the rewritten file to the caller.
// With "Save changes after edit" on (2026-11-30) a move never asks: the changes
// are saved already, so they go with it. Leaving the edit mode by key
// (2026-11-30): Enter saves and leaves — with nothing edited it just leaves;
// Esc (`close`) leaves, asking the same Save / Discard / Stay when edited.

import { useCallback, useState } from "react";
import type { EditNav } from "./useEditMode";

export type GoMode = "ask" | "save" | "discard" | "save-approve" | "discard-decline";

export interface RowMoves {
  /** A move (or, "close", leaving the edit mode) asked while something changed: Save / Discard / Stay. */
  leave: 1 | -1 | "close" | null;
  resolveLeave: (choice: "save" | "discard" | "stay") => void;
  go: (dir: 1 | -1, mode: GoMode) => void;
  finish: () => void;
  /** Esc: leaves the edit mode — at once when nothing was edited, else it asks (with autosave: saves and leaves). */
  close: () => void;
}

export interface RowMovesArgs {
  nav?: EditNav;
  onFinish: (markup: string) => void;
  /** Leaves the edit mode without writing. */
  onClose?: () => void;
  /** Was the artwork edited? */
  dirty?: boolean;
  autosave?: boolean;
}

export function useRowMoves(a: RowMovesArgs, markup: () => string | null): RowMoves {
  const [leave, setLeave] = useState<1 | -1 | "close" | null>(null);
  const go = useCallback((dir: 1 | -1, mode: GoMode) => {
    const nav = a.nav;
    if (nav === undefined) return;
    if (mode === "save-approve") { nav.onGo(dir, markup(), "approved"); return; }
    if (mode === "discard-decline") { nav.onGo(dir, null, "declined"); return; }
    if (!(dir === 1 ? nav.canNext : nav.canPrev)) return;
    const out = markup();
    if (out === null || mode === "discard") nav.onGo(dir, null);
    else if (mode === "save" || a.autosave === true) nav.onGo(dir, out);
    else setLeave(dir);
  }, [a.nav, a.autosave, markup]);
  return { leave, go, ...useLeaving(a, markup, { leave, setLeave, go }) };
}

interface Asked { leave: RowMoves["leave"]; setLeave: (to: RowMoves["leave"]) => void; go: RowMoves["go"] }

/** Out of the edit mode: Finish / Enter, Esc, and the answer to the Save / Discard / Stay question. */
function useLeaving(a: RowMovesArgs, markup: () => string | null, asked: Asked): Pick<RowMoves, "finish" | "close" | "resolveLeave"> {
  const { onFinish, onClose, dirty, autosave } = a;
  const { leave, setLeave, go } = asked;
  const finish = useCallback(() => {
    const out = markup();
    if (out !== null) onFinish(out);
    else if (dirty !== true) onClose?.(); // nothing to save: Enter still leaves
  }, [markup, onFinish, onClose, dirty]);
  const close = useCallback(() => {
    if (dirty !== true) onClose?.();
    else if (autosave === true) finish();
    else setLeave("close");
  }, [dirty, autosave, finish, onClose, setLeave]);
  const resolveLeave = useCallback((choice: "save" | "discard" | "stay") => {
    const dir = leave;
    setLeave(null);
    if (dir === null || choice === "stay") return;
    if (dir !== "close") go(dir, choice);
    else if (choice === "save") finish();
    else onClose?.();
  }, [leave, setLeave, go, finish, onClose]);
  return { finish, close, resolveLeave };
}
