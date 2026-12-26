// useSheetHover.ts — which icon has its tools open (2026-12-24). The builder's rule (SvgBuilderQuickEdit): they appear
// beside the icon under the pointer and stay while the pointer is on them. Small icons stand close, so an icon is
// chosen only after the pointer rested on it for a moment: crossing the others on the way changes nothing.
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

const REST_MS = 160;
const LEAVE_MS = 400;

export const TOOLS_CLASS = "svg-sheet-tools";

/** The icon an event is about. */
export function cellIdOf(target: EventTarget | null): string | null {
  return target instanceof Element ? target.closest("[data-sheet-id]")?.getAttribute("data-sheet-id") ?? null : null;
}

const onTools = (target: EventTarget | null) => target instanceof Element && target.closest(`.${TOOLS_CLASS}`) !== null;

export function useSheetHover() {
  const [id, setId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const later = useCallback((next: string | null, ms: number) => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; setId(next); }, ms);
  }, []);
  const keep = useCallback(() => { if (timer.current !== null) clearTimeout(timer.current); timer.current = null; }, []);
  useEffect(() => keep, [keep]);
  const on = useMemo(() => ({
    onMouseOver: (e: MouseEvent) => {
      if (onTools(e.target)) return keep();
      const over = cellIdOf(e.target);
      later(over, over === null ? LEAVE_MS : REST_MS);
    },
    onMouseLeave: () => later(null, LEAVE_MS),
  }), [keep, later]);
  return { id, on };
}
