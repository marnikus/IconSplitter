// useSheetView.ts — what the canvas of the small preview shows (2026-12-24): its size, and the icons in view. Only
// those are drawn: a list has thousands. Scrolling renders again only when another line of icons comes near.
import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { cellsInView, type SheetLayout, type Size } from "../../lib/svgsheet";

/** No layout to measure (a test, a hidden tab): a common width, and every icon is drawn. */
const UNKNOWN: Size = { width: 1000, height: 0 };

export function useViewSize(canvas: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>(UNKNOWN);
  useLayoutEffect(() => {
    const node = canvas.current;
    if (node === null) return undefined;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = node;
      if (width > 0 && height > 0) setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const seen = new ResizeObserver(measure);
    seen.observe(node);
    return () => seen.disconnect();
  }, [canvas]);
  return size;
}

interface Drawn { layout: SheetLayout; count: number; zoom: number; height: number }

/** The first and the one-after-last icon to draw. */
export function useCellsInView(canvas: RefObject<HTMLElement | null>, { layout, count, zoom, height }: Drawn): readonly [number, number] {
  const read = useCallback((): [number, number] =>
    cellsInView(layout, count, { top: (canvas.current?.scrollTop ?? 0) / zoom, height: height / zoom }), [canvas, layout, count, zoom, height]);
  const [, redraw] = useState(0);
  const [from, to] = read();
  useEffect(() => {
    const node = canvas.current;
    if (node === null) return undefined;
    let frame = 0;
    const look = () => {
      frame = 0;
      const now = read();
      if (now[0] !== from || now[1] !== to) redraw((n) => n + 1);
    };
    const onScroll = () => { if (frame === 0) frame = requestAnimationFrame(look); };
    look(); // a zoom moves the scroll after the drawing
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => { node.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
  }, [canvas, read, from, to]);
  return [from, to];
}
