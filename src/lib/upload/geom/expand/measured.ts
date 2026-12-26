// measured.ts — how far a pen's outline reaches, without writing the outline (2026-12-26). An export measures its icon
// four or five times (shippedbounds.ts); each time every line was outlined, written as path data and read back, two
// thirds of the export's time. Here the points stay points, rounded as the file rounds them, so the measure is the
// same to the last digit; and the same line under the same pen is outlined once.

import { roundedForFile, shapeOutline, type Outline } from "../outline";
import { expandOutline } from "./assemble";
import type { DashSpec } from "./dash";
import type { Pen } from "./pen";

/** Every point of the outline (controls included), flat x,y; empty when the pen draws nothing. */
export type Hull = readonly number[];

/** One icon has some dozens of lines, measured at two or three sizes. */
const KEPT_MAX = 256;
const kept = new Map<string, Hull>();
/** The hulls of elements put into a tree that is only measured. */
const hulls = new WeakMap<Element, Hull>();

export const knowHull = (el: Element, hull: Hull): void => { hulls.set(el, hull); };
export const knownHull = (el: Element): Hull | undefined => hulls.get(el);

/** A move draws nothing by itself: its point counts once a line starts there (as reading the path data back does). */
function hullOf({ ops }: Outline): Hull {
  const out: number[] = [];
  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i], next = ops[i + 1]?.op;
    if (op.op === "Z" || (op.op === "M" && next !== "L" && next !== "C")) continue;
    if (op.op === "C") out.push(roundedForFile(op.x1), roundedForFile(op.y1), roundedForFile(op.x2), roundedForFile(op.y2));
    out.push(roundedForFile(op.x), roundedForFile(op.y));
  }
  return out;
}

const keyOf = (el: Element, pen: Pen, dash: DashSpec): string | null => {
  const d = el.nodeName.toLowerCase() === "path" ? el.getAttribute("d") : null;
  return d === null ? null : `${pen.width} ${pen.cap} ${pen.join} ${pen.miter} ${dash.offset} ${dash.pattern?.join() ?? ""}|${d}`;
};

/** null: the shape has no geometry; undefined: a number is out of range, only the written outline can tell. */
export function penHull(el: Element, pen: Pen, dash: DashSpec): Hull | null | undefined {
  const key = keyOf(el, pen, dash), had = key === null ? undefined : kept.get(key);
  if (had !== undefined) return had;
  const outline = shapeOutline(el);
  if (outline === null) return null;
  const hull = hullOf(expandOutline(outline, pen, dash));
  if (!hull.every(Number.isFinite)) return undefined;
  if (key !== null) {
    if (kept.size >= KEPT_MAX) kept.delete(kept.keys().next().value as string);
    kept.set(key, hull);
  }
  return hull;
}
