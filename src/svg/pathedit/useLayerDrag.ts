// useLayerDrag.ts — rows of the Layers panel are dragged to another place
// (2027-01-01): a press that moves a few pixels takes the row — with all that
// is selected when it is one of them — a line shows where it lands, a group's
// row lights up when it goes inside, letting go moves it (lib/pathedit/
// layermove, one undo step), Esc puts it down. Near the list's ends it scrolls.

import { useCallback, useEffect, useRef, useState, type PointerEvent as Press, type RefObject } from "react";
import { dropAt, type Landing, type RowBox } from "../../lib/pathedit/layerdrop";
import { canDrop, draggedRows, dropSession } from "../../lib/pathedit/layermove";
import type { EditorState } from "../../lib/pathedit/gesture";

/** How far the pointer moves before a press is a drag, and how near the list's ends it scrolls (px). */
const START = 4, EDGE = 24, SCROLL = 6;

export interface LayerDrag {
  rows: readonly string[];
  /** Where it would land; null = it cannot go there. */
  to: Landing | null;
  x: number; y: number;
}

interface DragArgs {
  source: string;
  st: EditorState | null;
  setSt: (st: EditorState) => void;
  list: RefObject<HTMLDivElement | null>;
  /** The list's rows, in its order. */
  rows: readonly { key: string; depth: number }[];
}

let putDown: (() => void) | null = null;
/** Esc: the drag under way ends with nothing moved; false when there is none (useModeKeys asks it first). */
export function cancelLayerDrag(): boolean {
  if (putDown === null) return false;
  putDown();
  return true;
}

/** The rows' places on the screen. */
function boxesOf(list: HTMLElement, rows: DragArgs["rows"]): RowBox[] {
  const drawn = list.querySelectorAll<HTMLElement>("[data-layer]");
  return rows.flatMap((r, k) => { const at = drawn[k]?.getBoundingClientRect(); return at === undefined ? [] : [{ ...r, top: at.top, height: at.height }]; });
}

/** The drag at this pointer position. */
function dragAt(a: DragArgs, rows: readonly string[], x: number, y: number): LayerDrag {
  const list = a.list.current;
  const to = list === null ? null : dropAt(boxesOf(list, a.rows), { x: x - list.getBoundingClientRect().left, y });
  return { rows, x, y, to: to !== null && a.st !== null && canDrop(a.source, a.st.session, rows, to) ? to : null };
}

/** Nothing to draw anew while the pointer rests. */
const sameDrag = (a: LayerDrag | null, b: LayerDrag): boolean => a !== null && a.x === b.x && a.y === b.y && a.to?.key === b.to?.key && a.to?.at === b.to?.at;

/** Scrolls the list while the pointer is at one of its ends. */
function scrollNear(list: HTMLElement | null, y: number): void {
  const box = list?.getBoundingClientRect();
  if (list === null || box === undefined) return;
  if (y < box.top + EDGE) list.scrollTop -= SCROLL;
  else if (y > box.bottom - EDGE) list.scrollTop += SCROLL;
}

export function useLayerDrag(args: DragArgs) {
  const latest = useRef(args);
  latest.current = args;
  const [drag, setDrag] = useState<LayerDrag | null>(null);
  /** The last press became a drag: the click that ends it selects nothing. */
  const moved = useRef(false);
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);

  const press = useCallback((key: string) => (e: Press<HTMLElement>) => {
    moved.current = false;
    const st = latest.current.st;
    if (e.button !== 0 || st === null) return;
    stop.current();
    const rows = draggedRows(latest.current.source, st.session, key);
    stop.current = followed({ x: e.clientX, y: e.clientY }, {
      show: (x, y) => { moved.current = true; scrollNear(latest.current.list.current, y); const now = dragAt(latest.current, rows, x, y); setDrag((was) => (sameDrag(was, now) ? was : now)); },
      drop: (x, y) => {
        const a = latest.current, { to } = dragAt(a, rows, x, y);
        if (to !== null && a.st !== null) a.setSt({ ...a.st, session: dropSession(a.source, a.st.session, rows, to) });
      },
      end: () => setDrag(null),
    });
  }, []);
  return { drag, press, wasDrag: () => moved.current };
}

interface Steps { show: (x: number, y: number) => void; drop: (x: number, y: number) => void; end: () => void }

/** Follows the pointer from a press on: shown once it moved far enough — and again while it rests, so the list scrolls on — dropped where it is let go. Returns what ends it. */
function followed(from: { x: number; y: number }, steps: Steps): () => void {
  let at = from, timer: number | null = null;
  const move = (e: PointerEvent) => {
    at = { x: e.clientX, y: e.clientY };
    if (timer === null && Math.hypot(at.x - from.x, at.y - from.y) < START) return;
    if (timer === null) { timer = window.setInterval(() => steps.show(at.x, at.y), 40); putDown = end; }
    steps.show(at.x, at.y);
  };
  const end = () => {
    if (timer !== null) { window.clearInterval(timer); putDown = null; }
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", end);
    steps.end();
  };
  const up = (e: PointerEvent) => { const dragged = timer !== null; end(); if (dragged) steps.drop(e.clientX, e.clientY); };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", end);
  return end;
}
