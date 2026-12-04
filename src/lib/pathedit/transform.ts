// transform.ts — transform mode in edit mode (2026-12-04, user): Ctrl+T (or E)
// takes the selected object, or the group / all selected objects, whole into
// the selection box and shows an ANCHOR POINT (the pivot), at the box's centre
// at first. The point can be dragged anywhere (it snaps to the box's corners,
// edge middles and centre). It is kept RELATIVE to the box (`u`, `v`), so it
// follows the objects when they move or scale; a rotation turns around it and
// keeps it in place. Shift + a scale handle scales evenly in every direction
// about it. The point is not part of the drawing: moving it is no undo step.
// Pure.

import { selectionBox, type Box, type BoxHandleId, type ScaleSpec } from "./scale";
import { setTool, type EditSession } from "./session";
import type { AnchorRef, Pt } from "./model";

/** Transform mode: where the anchor point sits in the box (0..1 each way), for which objects. */
export interface TransformMode { u: number; v: number; objects: number[] }

const sameSet = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((x) => b.includes(x));

/** Every point of the selected objects — and of lines picked that belong to none. */
function wholeSelection(s: EditSession): AnchorRef[] {
  const picked = new Set(s.selection.map((r) => r.sub));
  const subs = s.model.subs.flatMap((sub, k) => ((sub.owner !== undefined && s.objects.includes(sub.owner)) || picked.has(k) ? [k] : []));
  return subs.flatMap((k) => s.model.subs[k].anchors.map((_, i) => ({ sub: k, i })));
}

/**
 * Ctrl+T / E: transform mode on for the selected objects (the Select tool, the
 * box round them whole), or off. Only a SHOWN mode is turned off: one whose box
 * is gone (nothing picked, another tool) is taken up again at once.
 */
export function toggleTransform(s: EditSession): EditSession {
  if (transformPivot(s) !== null) return leaveTransform(s);
  const selection = wholeSelection(s);
  if (selection.length < 2) return s;
  return { ...setTool(s, "select"), selection, transform: { u: 0.5, v: 0.5, objects: [...s.objects] } };
}

/** After an undo / redo (which clear the picked points): the mode's objects whole again, or the mode off when too little is left. */
export function retakeTransform(s: EditSession): EditSession {
  if (s.transform === undefined) return s;
  const selection = wholeSelection(s);
  return selection.length < 2 ? leaveTransform(s) : { ...s, selection };
}

/** Transform mode off; the selection stays. */
export function leaveTransform(s: EditSession): EditSession {
  const out = { ...s };
  delete out.transform;
  return out;
}

/** The anchor point in path units, or null outside transform mode. Other objects picked since: their centre. */
export function transformPivot(s: EditSession, box: Box | null = selectionBox(s.model, s.selection)): Pt | null {
  const t = s.transform;
  if (t === undefined || s.tool !== "select" || box === null) return null;
  const own = sameSet(t.objects, s.objects);
  const u = own ? t.u : 0.5, v = own ? t.v : 0.5;
  return { x: box.x0 + u * (box.x1 - box.x0), y: box.y0 + v * (box.y1 - box.y0) };
}

/** The session with the anchor point at `p` (kept relative to `box`). */
export function withPivot(s: EditSession, box: Box, p: Pt): EditSession {
  if (s.transform === undefined) return s;
  const frac = (v: number, lo: number, hi: number) => (hi - lo < 1e-9 ? 0.5 : (v - lo) / (hi - lo));
  return { ...s, transform: { u: frac(p.x, box.x0, box.x1), v: frac(p.y, box.y0, box.y1), objects: [...s.objects] } };
}

/** The box's nine reference points: corners, edge middles, centre. */
function referencePoints(b: Box): Pt[] {
  const xs = [b.x0, (b.x0 + b.x1) / 2, b.x1], ys = [b.y0, (b.y0 + b.y1) / 2, b.y1];
  return xs.flatMap((x) => ys.map((y) => ({ x, y })));
}

/** Where a dragged anchor point lands: on a reference point within `r`, else at `p`. */
export function snapPivot(box: Box, p: Pt, r: number): Pt {
  let best: { pt: Pt; d: number } | null = null;
  for (const pt of referencePoints(box)) {
    const d = Math.hypot(pt.x - p.x, pt.y - p.y);
    if (d <= r && (best === null || d < best.d)) best = { pt, d };
  }
  return best === null ? { x: p.x, y: p.y } : best.pt;
}

/** The smallest factor a scale may reach (no flip through zero). */
const MIN_FACTOR = 0.01;

/**
 * Shift + a handle in transform mode: ONE factor for both axes about the anchor
 * point `c` — how far the pointer went from `c` compared with where it was
 * pressed, along the handle's own axes (a corner both, an edge its one).
 */
export function pivotScale(id: BoxHandleId, c: Pt, start: Pt, p: Pt): ScaleSpec {
  const useX = id.includes("e") || id.includes("w"), useY = id.includes("n") || id.includes("s");
  const dx = start.x - c.x, dy = start.y - c.y;
  const num = (useX ? (p.x - c.x) * dx : 0) + (useY ? (p.y - c.y) * dy : 0);
  const den = (useX ? dx * dx : 0) + (useY ? dy * dy : 0);
  const f = den < 1e-9 ? 1 : Math.max(MIN_FACTOR, num / den);
  return { origin: c, sx: f, sy: f };
}
