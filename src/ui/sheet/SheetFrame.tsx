// SheetFrame.tsx — one icon's box on a small preview (2026-12-24; shared by three tabs since 2026-12-26): its place, its
// states for the CSS, its name for a reader, and what keeps a sheet of hundreds quick: icons come in groups.
import type { ReactNode, RefObject } from "react";
import { createGather } from "../../lib/gather";

/** Every icon coming in repaints the sheet, so they come in groups; the first is there at once. One sheet is seen at a time. */
export const inGroups = createGather(120);

/** What the sheet says to each of its cells. Plain values: a cell is drawn again only when one of them changes. */
export interface CellPlace { x: number; y: number; width: number; height: number; checked: boolean; active: boolean }

export interface SheetFrameProps extends CellPlace {
  ids: string;
  id: string;
  label: string;
  busy?: boolean;
  /** Generate SVG's review status (its dot is made by the CSS). */
  review?: string;
  /** Where the drawing goes (a shadow root). */
  art: RefObject<HTMLSpanElement | null>;
  /** Why it cannot be drawn; null when it can. */
  error: string | null;
  children?: ReactNode;
}

export default function SheetFrame({ ids, id, label, busy, review, art, error, x, y, width, height, checked, active, children }: SheetFrameProps) {
  return (
    <div role="option" aria-selected={checked} aria-current={active ? "true" : undefined} data-sheet-id={id} data-testid={`${ids}-cell-${id}`}
      data-review={review} data-busy={busy ? "true" : undefined} className={`svg-sheet-cell${active ? " active" : ""}`}
      aria-label={label} style={{ left: x, top: y, width, height }}>
      <span ref={art} className="svg-sheet-art" aria-hidden="true" />
      {error !== null && <span className="svg-sheet-failed" title={error}>!</span>}
      {children}
    </div>
  );
}

/** The dots at an icon's corner, one per colour. */
export function SheetDots({ colors }: { colors: readonly string[] }) {
  if (colors.length === 0) return null;
  return <span className="svg-sheet-dots" aria-hidden="true">{colors.map((c, i) => <i key={i} className="svg-sheet-dot" style={{ background: c }} />)}</span>;
}
