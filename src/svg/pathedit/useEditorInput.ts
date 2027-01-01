// useEditorInput.ts — DOM events → the editor's pure gesture rules
// (lib/pathedit/gesture), 2026-11-06. A pointer position becomes a point in the
// edited path's OWN units through the path's screen matrix (so transforms and
// zoom are honoured) together with the units-per-pixel scale the hit radii
// need. While edit mode is on the window's keys belong to it: the edit mode's
// own keys first (onKey), then the session's (Delete, Esc, Enter, Ctrl+Z,
// Ctrl+Shift+Z / Ctrl+Y); no other app shortcut runs. Text fields keep theirs.

import { useEffect, useRef, type RefObject } from "react";
import { cursorAt, doubleClick, hoverAt, keyDown, pointerDown, pointerMove, pointerUp, type EditorState, type PointerInput } from "../../lib/pathedit/gesture";

/** A curved-arrow rotate cursor (inline SVG), with a plain fallback. */
const ROTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M5 12a7 7 0 1 1 2.05 4.95" fill="none" stroke="#fff" stroke-width="4"/><path d="M5 12a7 7 0 1 1 2.05 4.95" fill="none" stroke="#1a8cff" stroke-width="2"/><path d="M2 9l3 4 3-4z" fill="#1a8cff"/></svg>')}") 12 12, alias`;

/** Shows the box's rotate / resize cursor while hovering (nothing held). */
function hoverCursor(node: HTMLElement, c: { current: EditorInputCtx }, e: PointerEvent): void {
  const { state, pathEl } = c.current;
  const path = pathEl();
  // the Fill / Eyedropper tools keep their own cursor (CSS) over the selection box too (2026-11-30)
  const busy = state === null || state.drag !== null || PAINT_TOOLS.has(state.session.tool);
  const input = path === null || busy ? null : inputOf(path, e, c.current.pickPx);
  const kind = input === null || state === null ? null : cursorAt(state, input);
  node.style.cursor = kind === null ? "" : kind === "rotate" ? ROTATE_CURSOR : kind;
}
import { isTextField } from "../../selection/hotkeys";
import { isQuickFill } from "./useEditFill";
import { layoutKey } from "../../lib/shortcutkeys";

/** Tools whose click paints or picks colour: a double-click never selects a line with them. */
const PAINT_TOOLS: ReadonlySet<string> = new Set(["fill", "eyedrop"]);

/** Alt + Shift over a line shows the stretch an Alt + Shift click would remove (2026-11-09). */
function hoverHint(c: { current: EditorInputCtx }, e: PointerEvent): void {
  const { state, pathEl, setState } = c.current;
  const path = pathEl();
  const input = path === null || state === null || state.drag !== null ? null : inputOf(path, e, c.current.pickPx);
  const next = input === null || state === null ? null : hoverAt(state, input);
  if (next !== null && next !== state) setState(next);
}

interface Matrix { a: number; b: number; c: number; d: number; e: number; f: number }
type Ctm = { getScreenCTM?: () => (Matrix & { inverse: () => Matrix }) | null };

/** The client point in the element's own units, and how many units one screen pixel is. */
export function toPathSpace(path: Element, clientX: number, clientY: number): { x: number; y: number; unitsPerPx: number } | null {
  const m = (path as unknown as Ctm).getScreenCTM?.() ?? null;
  if (m === null) return null;
  const inv = m.inverse();
  const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
  return { x: inv.a * clientX + inv.c * clientY + inv.e, y: inv.b * clientX + inv.d * clientY + inv.f, unitsPerPx: 1 / scale };
}

export interface EditorInputCtx {
  host: RefObject<HTMLElement | null>;
  /** The layer round the artboard (behind the art): a press there edits like on the art, so points beyond the border react too. */
  margin?: RefObject<HTMLElement | null>;
  /** The element whose units the editor works in: the icon's root <svg>. */
  pathEl: () => Element | null;
  state: EditorState | null;
  setState: (next: EditorState) => void;
  onFinish: () => void;
  /** Edit settings' click tolerance for picking a shape, in screen px. */
  pickPx?: number;
  /** A press asked first (the Fill tool, 2026-11-27); true = used, the editor's own gesture does not start. */
  onPress?: (input: PointerInput, e: PointerEvent) => boolean;
  /** The edit mode's own keys (rows, stroke view, tools), asked first; true = used. */
  onKey?: (e: KeyboardEvent) => boolean;
}

function inputOf(path: Element, e: PointerEvent | MouseEvent, pickPx?: number): PointerInput | null {
  const at = toPathSpace(path, e.clientX, e.clientY);
  if (at === null) return null;
  return { p: { x: at.x, y: at.y }, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, shift: e.shiftKey, unitsPerPx: at.unitsPerPx, target: pickedPath(e), time: e.timeStamp, ...(pickPx === undefined ? {} : { pickPx }) };
}

/** The icon path a click landed on (its data-edit-path number), if any. */
function pickedPath(e: Event): number | null {
  const target = e.composedPath()[0] as Element | undefined;
  const raw = target?.getAttribute?.("data-edit-path");
  return raw === null || raw === undefined ? null : Number(raw);
}

function useLatest<T>(value: T): { current: T } {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

type Step = (st: EditorState, i: PointerInput) => EditorState;

/** One pointer step on the current state, in the edited path's units. */
function applyPointer(c: { current: EditorInputCtx }, e: PointerEvent | MouseEvent, step: Step): void {
  const { state, pathEl, setState } = c.current;
  const path = pathEl();
  const input = path === null || state === null ? null : inputOf(path, e, c.current.pickPx);
  if (input !== null && state !== null) setState(step(state, input));
}

/** Offers the press to `onPress` first; true when it used it. */
function pressTaken(c: { current: EditorInputCtx }, e: PointerEvent): boolean {
  const { state, pathEl, onPress } = c.current;
  const path = pathEl();
  if (onPress === undefined || path === null || state === null) return false;
  const input = inputOf(path, e, c.current.pickPx);
  return input !== null && onPress(input, e);
}

/** The preview's event handlers: down starts (or picks a path), move/up keep going while the button is held. */
function pointerHandlers(c: { current: EditorInputCtx }, node: HTMLElement): Record<string, (e: Event) => void> {
  const up = () => { const st = c.current.state; if (st?.drag) c.current.setState(pointerUp(st)); };
  return {
    pointerdown: (ev) => {
      const e = ev as PointerEvent;
      if (isQuickFill(e)) { e.stopPropagation(); e.preventDefault(); pressTaken(c, e); return; } // Ctrl + right-click fills (2026-11-30)
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      if (c.current.state === null || pressTaken(c, e)) return;
      node.setPointerCapture?.(e.pointerId);
      applyPointer(c, e, pointerDown);
    },
    pointermove: (e) => { if (c.current.state?.drag) applyPointer(c, e as PointerEvent, pointerMove); else { hoverCursor(node, c, e as PointerEvent); hoverHint(c, e as PointerEvent); } },
    pointerup: up,
    pointercancel: up,
    dblclick: (e) => { e.stopPropagation(); if (!PAINT_TOOLS.has(c.current.state?.session.tool ?? "select")) applyPointer(c, e as MouseEvent, doubleClick); },
    click: (e) => e.stopPropagation(),
    // no browser menu over the fill gesture (on a Mac, Ctrl + click is itself the right-click)
    contextmenu: (e) => { if ((e as MouseEvent).ctrlKey || (e as MouseEvent).metaKey) e.preventDefault(); },
  };
}

/** The art and the margin round it: the same handlers on both (each captures the pointer on its own node). */
function usePointer(c: { current: EditorInputCtx }): void {
  useEffect(() => {
    const nodes = [c.current.host.current, c.current.margin?.current ?? null].filter((n): n is HTMLElement => n !== null);
    const bound = nodes.map((node) => ({ node, handlers: Object.entries(pointerHandlers(c, node)) }));
    for (const { node, handlers } of bound) for (const [type, fn] of handlers) node.addEventListener(type, fn);
    return () => { for (const { node, handlers } of bound) for (const [type, fn] of handlers) node.removeEventListener(type, fn); };
  }, [c]);
}

/** While the session is open, the editor owns the keyboard (text fields excepted). */
function useKeys(c: { current: EditorInputCtx }): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = c.current.state;
      if (isTextField(e.target)) return;
      // edit mode on: no other app shortcut runs until it is off
      e.stopImmediatePropagation();
      if (c.current.onKey?.(e)) { e.preventDefault(); return; }
      if (st === null) return;
      const r = keyDown(st, { key: layoutKey(e), ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, repeat: e.repeat });
      if (!r.handled) return;
      e.preventDefault();
      c.current.setState(r.state);
      if (r.finish) c.current.onFinish();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [c]);
}

/**
 * Events can come faster than React re-renders (a down + move in one task), so
 * the hook keeps the newest state itself: every step reads what the last one set.
 */
export function useEditorInput(ctx: EditorInputCtx): void {
  const live = useRef(ctx.state);
  live.current = ctx.state;
  const c = useLatest({
    ...ctx,
    get state() { return live.current; },
    setState: (next: EditorState) => { live.current = next; ctx.setState(next); },
  });
  usePointer(c);
  useKeys(c);
}
