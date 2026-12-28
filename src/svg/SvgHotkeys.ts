// SvgHotkeys.ts — the Generate SVG tab's keyboard layer (prompt §2, a11y §14).
// Reuses the Selection rules (RULE 10): arrows walk the active row, Space
// toggles its checkbox, G/A/D/W/V act on the active row only, and Escape closes
// an open dialog without sending anything. Text fields keep their keystrokes.
// One chord (2026-12-13): Ctrl/⌘+Shift+G marks the active row "Regenerate SVG —
// geometry"; the list then moves to the next pending row like any single mark.
// (In the SVG edit mode the same chord is Ungroup: the editor owns the keyboard.)

import { useEffect, useRef } from "react";
import { isTextField } from "../selection/hotkeys";
import { nextVisibleId } from "../lib/reviewselect";
import { isNativeListKeyTarget } from "../ui/rowgesture";
import type { ReviewStatus } from "../lib/svgmodel";
import { shownVersion } from "./rowmodel";
import { openSvgEditor } from "./pathedit/editmodalstore";
import { editableRow } from "./pathedit/editnav";
import type { SvgRow } from "./types";

export interface SvgHotActions {
  visible: SvgRow[];
  activeId: string | null;
  dialogOpen: boolean;
  setActive: (id: string) => void;
  toggleCheck: (id: string) => void;
  generate: (ids: string[]) => void;
  decide: (ids: string[], decision: ReviewStatus) => void;
  showCode: (id: string, version: number) => void;
  dismissDialog: () => void;
}

export function useSvgHotkeys(actions: SvgHotActions, enabled = true): void {
  // The panel builds this bag per render; reading it through a ref keeps ONE
  // window listener for the tab's lifetime (the callbacks it holds are stable).
  const held = useRef(actions);
  held.current = actions;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const a = held.current;
      if (e.key === "Escape" && a.dialogOpen) return a.dismissDialog();
      // A dialog is modal: Escape closes it and nothing else reaches the list
      // behind it. Otherwise a keystroke could re-plan the confirmation (the
      // "g" shortcut) and silently change what it is about to send.
      if (a.dialogOpen) return;
      if (isGeometryChord(e)) return markGeometry(e, a);
      if (swallowed(e)) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") return walk(e, a, e.key === "ArrowDown" ? 1 : -1);
      const row = a.visible.find((r) => r.source.id === a.activeId);
      if (row !== undefined) runRowKey(e, row, a);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

/** Ctrl/⌘+Shift+G, nothing else held, not while typing. */
function isGeometryChord(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "g" && !isTextField(e.target);
}

/** The active row's SVG is marked for a geometry redo; a row with no SVG leaves the chord to the browser. */
function markGeometry(e: KeyboardEvent, a: SvgHotActions): void {
  const row = a.visible.find((r) => r.source.id === a.activeId);
  if (row === undefined || shownVersion(row) === null) return;
  e.preventDefault(); // Chrome's "find previous"
  a.decide([row.source.id], "regen-geometry");
}

/** Shortcuts belong to the list, never to a chord or to text being composed. */
function swallowed(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || isTextField(e.target)) return true;
  // Enter on a focused button keeps doing what the button does (2026-11-06)
  const nativeKey = e.key === " " || e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp";
  return nativeKey && isNativeListKeyTarget(e.target);
}

/** One entry per key, so adding a shortcut never deepens a branch chain. */
const ROW_KEYS: Record<string, (row: SvgRow, a: SvgHotActions) => void> = {
  " ": (row, a) => a.toggleCheck(row.source.id),
  g: (row, a) => a.generate([row.source.id]),
  a: (row, a) => { if (shownVersion(row) !== null) a.decide([row.source.id], "approved"); },
  d: (row, a) => a.decide([row.source.id], "declined"),
  w: (row, a) => { if (shownVersion(row) !== null) a.decide([row.source.id], "needs-review"); },
  v: (row, a) => { const v = shownVersion(row); if (v !== null) a.showCode(row.source.id, v.version); },
  // Enter opens the active row in the SVG edit mode (2026-11-06)
  enter: (row) => { if (editableRow(row)) openSvgEditor(row.source.id); },
};

function runRowKey(e: KeyboardEvent, row: SvgRow, a: SvgHotActions): void {
  const action = ROW_KEYS[e.key.toLowerCase()];
  if (!action) return;
  e.preventDefault();
  action(row, a);
}

/** Moves the active row and keeps it in view, exactly like the V2 list. */
function walk(e: KeyboardEvent, a: SvgHotActions, step: 1 | -1): void {
  e.preventDefault();
  const next = nextVisibleId(a.visible.map((r) => r.source.id), a.activeId, step);
  if (next) a.setActive(next);
}
