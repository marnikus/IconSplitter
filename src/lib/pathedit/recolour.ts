// recolour.ts — the edit mode's colour on the selected shapes (2026-11-30, user:
// "after the colour changed it should apply live to the object — to fill or
// stroke"). A shape that fills gets the colour as its fill; a line-only shape
// (every part stroked only) gets it as its stroke colour. A shape whose line was
// expanded or dropped and that does not fill is left as it is. Pure.

import { paintOf } from "./layertree";
import type { PathModel } from "./model";
import { cssToHex } from "./palette";

type Part = "fill" | "stroke" | null;

/** What the colour goes to on object `owner`. */
function partOf(m: PathModel, owner: number): Part {
  const subs = m.subs.filter((s) => s.owner === owner);
  if (subs.length === 0) return null;
  if (subs.some((s) => s.paints !== false)) return "fill";
  return m.nostroke?.includes(owner) ? null : "stroke";
}

/** The model with `color` on each selected object's fill or stroke; null when nothing could take it. */
export function colorObjects(m: PathModel, owners: readonly number[], color: string): PathModel | null {
  let out = m;
  for (const o of owners) {
    const part = partOf(m, o);
    if (part === "fill") out = { ...out, paint: { ...out.paint, [o]: color } };
    else if (part === "stroke") out = { ...out, strokes: { ...out.strokes, [o]: color } };
  }
  return out === m ? null : out;
}

/**
 * The colour object `owner` shows (2026-11-30: the colour bar follows the selection): its fill, or a line-only
 * shape's line colour — the session's own first, else the file's. Null when it is none or not a plain colour.
 */
export function objectColor(source: string, m: PathModel, owner: number): string | null {
  const part = partOf(m, owner);
  if (part === null) return null;
  const paint = paintOf(source, m, owner);
  return cssToHex(part === "fill" ? paint.fill : paint.stroke);
}
