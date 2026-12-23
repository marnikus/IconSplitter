// factorylinedrag.ts — a factory's line is dragged by its handle to another place
// (2026-12-23, docs/current/sor/stock-upload-factory.md). Only the handle starts a
// drag: text in a line's fields must stay selectable with the mouse. The ↑ ↓
// buttons do the same for the keyboard and for touch.

import { useState, type DragEvent } from "react";
import type { FactoryLine } from "./factorymodel";

/** Its own kind, so a line let go over a text field writes nothing into it. */
const LINE_KIND = "application/x-iconsplitter-factory-line";

/** `gap` = the place between the lines it would land in: 0 above the first, `lines.length` below the last. */
interface Drag { from: number; gap: number }

export function movedLine(lines: readonly FactoryLine[], from: number, to: number): FactoryLine[] {
  const next = [...lines];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

const isMove = ({ from, gap }: Drag): boolean => gap !== from && gap !== from + 1;

/** The gap nearest to the pointer: below every line whose middle is above it. */
function gapAt(list: Element, y: number): number {
  return [...list.children].filter((row) => { const at = row.getBoundingClientRect(); return at.top + at.height / 2 < y; }).length;
}

/** How line `k` of `count` looks while one is dragged. */
function lineClass(drag: Drag | null, k: number, count: number): string {
  if (drag === null) return "";
  if (drag.from === k) return " is-dragged";
  if (!isMove(drag)) return "";
  if (drag.gap === k) return " is-drop-before";
  return drag.gap === count && k === count - 1 ? " is-drop-after" : "";
}

export function useLineDrag(lines: readonly FactoryLine[], onLines: (lines: FactoryLine[]) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const start = (from: number) => (e: DragEvent<HTMLElement>) => {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(LINE_KIND, String(from));
    const row = e.currentTarget.closest("li");
    if (row !== null) e.dataTransfer.setDragImage(row, 16, 16);
    setDrag({ from, gap: from });
  };
  const over = (e: DragEvent<HTMLElement>) => {
    if (drag === null) return; // not one of these lines
    e.preventDefault();
    const gap = gapAt(e.currentTarget, e.clientY);
    if (gap !== drag.gap) setDrag({ ...drag, gap });
  };
  const drop = (e: DragEvent<HTMLElement>) => {
    if (drag === null) return;
    e.preventDefault();
    const at: Drag = { from: drag.from, gap: gapAt(e.currentTarget, e.clientY) };
    setDrag(null);
    if (isMove(at)) onLines(movedLine(lines, at.from, at.gap > at.from ? at.gap - 1 : at.gap));
  };
  return {
    classOf: (k: number) => lineClass(drag, k, lines.length),
    handle: (k: number) => ({ draggable: true, onDragStart: start(k), onDragEnd: () => setDrag(null) }),
    list: { onDragOver: over, onDrop: drop },
  };
}
export type LineDrag = ReturnType<typeof useLineDrag>;
