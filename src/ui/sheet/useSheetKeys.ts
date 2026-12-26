// useSheetKeys.ts — the small preview's own keys (2026-12-24): arrows walk its icons in both directions, Escape closes
// it. Asked before the list's keys (which know only ↑ ↓); every other key — A, D, W, G, V, Space, Enter, E, Q — stays the
// list's; where the list has nothing for Enter, `enter` says what it does. A window lying over the sheet, or a field
// being typed in, owns the keyboard.
import { useEffect, useRef } from "react";
import { stepCell, type ArrowKey } from "../../lib/svgsheet";
import { isTextField } from "../../selection/hotkeys";

export interface SheetKeys {
  ids: readonly string[];
  columns: number;
  activeId: string | null;
  setActive: (id: string) => void;
  /** A dialog of this tab is open (asked at the key). */
  covered: () => boolean;
  close: () => void;
  enter?: (id: string) => void;
}

const ARROWS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);
const isArrow = (key: string): key is ArrowKey => ARROWS.has(key);
/** Sliders and lists use the arrows themselves. */
const usesArrows = (target: EventTarget | null) => target instanceof Element && target.closest("select, input:not([type=checkbox])") !== null;
/** Enter on a button or a tick is that one's. */
const usesEnter = (target: EventTarget | null) => target instanceof Element && target.closest("button, a, input, select") !== null;
const chord = (e: KeyboardEvent) => e.ctrlKey || e.metaKey || e.altKey || e.shiftKey;
/** Any other window over the page, from this tab or from the top bar; one on a hidden tab does not count. */
const windowOpen = () => [...document.querySelectorAll('.svg-backdrop, [aria-modal="true"]')].some((n) => n.closest("[hidden]") === null);

function walk(k: SheetKeys, key: ArrowKey): void {
  const next = k.ids[stepCell(k.ids.length, k.columns, k.activeId === null ? -1 : k.ids.indexOf(k.activeId), key)];
  if (next !== undefined && next !== k.activeId) k.setActive(next);
}

/** Does this key belong to the sheet? Then what it does. */
function actionOf(e: KeyboardEvent, k: SheetKeys): (() => void) | null {
  if (chord(e) || isTextField(e.target)) return null;
  if (e.key === "Escape") return k.close;
  const { enter, activeId } = k;
  if (e.key === "Enter") return enter === undefined || activeId === null || usesEnter(e.target) ? null : () => enter(activeId);
  return isArrow(e.key) && !usesArrows(e.target) ? () => walk(k, e.key as ArrowKey) : null;
}

export function useSheetKeys(keys: SheetKeys, active: boolean): void {
  const held = useRef(keys);
  held.current = keys;
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (held.current.covered() || windowOpen()) return;
      const act = actionOf(e, held.current);
      if (act === null) return;
      e.preventDefault();
      e.stopPropagation();
      act();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [active]);
}
