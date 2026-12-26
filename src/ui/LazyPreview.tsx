// LazyPreview.tsx — lazy row previews for every list tab (2026-11-06). A row is
// rendered (its name, status, buttons; in the long lists when it is near, rowwindow.ts); its PREVIEW waits: the first
// EAGER_ROWS rows mount theirs at once, every later row shows an empty box of
// the same size until it comes within EDGE_ROWS rows of the visible area, then
// mounts its preview and KEEPS it (scrolling back never reloads or flickers).
// Nothing inside a waiting preview runs, so no file is read or decoded for it.
//
// Which rows are near is nearrows.ts's business (one observer per list). The
// look-ahead is generous so a quick scroll finds previews already there.
// Off (ui/lazypreviews), outside a list, or without IntersectionObserver:
// everything loads at once.

import { createContext, useContext, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { useLazyPreviews } from "./lazypreviews";
import { canWatch, EDGE_ROWS, watchNear } from "./nearrows";

/** Rows whose preview loads at once, whatever is visible. */
export const EAGER_ROWS = 20;
export { EDGE_ROWS };

export const RowIndex = createContext<number | null>(null);

/** Gives every row element its position, so its preview knows if it is among the first rows. */
export function withRowIndexes(rows: readonly ReactElement[]): ReactElement[] {
  return rows.map((row, index) => <RowIndex.Provider key={row.key ?? index} value={index}>{row}</RowIndex.Provider>);
}

/** One row's position for a list that is not a flat array of rows (the SVG builder's grouped artboards, 2026-12-16). */
export function LazyRow({ index, children }: { index: number; children: ReactNode }) {
  return <RowIndex.Provider value={index}>{children}</RowIndex.Provider>;
}

/** Calls `ready` once when `el` comes near; returns the cleanup. */
function whenNear(el: Element, rowSize: number, ready: () => void): () => void {
  if (!canWatch()) { ready(); return () => undefined; }
  return watchNear(el, rowSize, (near) => { if (near) ready(); return near; });
}

export interface LazyPreviewProps {
  /** The preview's height in px (its row's zoom height) — also the waiting box's. */
  size: number;
  /** The waiting box's width; the height by default (a square thumbnail). */
  width?: number;
  children: ReactNode;
}

export default function LazyPreview({ size, width, children }: LazyPreviewProps) {
  const on = useLazyPreviews();
  const index = useContext(RowIndex);
  const eager = !on || index === null || index < EAGER_ROWS;
  const [near, setNear] = useState(false);
  const box = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (eager || near || box.current === null) return undefined;
    return whenNear(box.current, size, () => setNear(true));
  }, [eager, near, size]);
  if (eager || near) return <>{children}</>;
  return <span ref={box} className="lazy-preview" aria-hidden="true" style={{ width: width ?? size, height: size }} />;
}
