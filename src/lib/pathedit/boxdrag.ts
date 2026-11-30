// boxdrag.ts — the selection box's scale and skew drags (moved out of
// gesture.ts, 2026-11-30): corner = free, edge = one direction, Shift keeps the
// proportions; an edge dragged along itself skews by angle (Shift: 15° steps).
// Pure.

import type { EditorState, PointerInput } from "./gesture";
import type { AnchorRef, PathModel, Pt } from "./model";
import { rotateAnchors, rotateAngle, scaleAnchors, scaleFor, type Box, type BoxHandleId } from "./scale";
import { preview } from "./session";
import { alongEdge, boxCenter, skewAnchors, skewAngleFor, skewedCorners, type SkewEdge } from "./skew";

export interface ScaleDrag { kind: "scale"; before: PathModel; refs: AnchorRef[]; handle: BoxHandleId; box: Box; start: Pt }
export interface RotateDrag { kind: "rotate"; before: PathModel; refs: AnchorRef[]; center: Pt; start: Pt }
export interface SkewDrag { kind: "skew"; before: PathModel; refs: AnchorRef[]; edge: SkewEdge; box: Box; start: Pt }

/** Corner: free; edge: one direction; Shift keeps the proportions. */
export function scaleMove(st: EditorState, d: ScaleDrag, input: PointerInput): EditorState {
  const f = scaleFor(d.handle, d.box, { dx: input.p.x - d.start.x, dy: input.p.y - d.start.y }, input.shift);
  return { ...st, session: preview(st.session, scaleAnchors(d.before, d.refs, f)) };
}

/** An edge drag: skew by the angle the pointer's travel asks for (Shift: 15° steps), and say so. */
export function skewMove(st: EditorState, d: SkewDrag, input: PointerInput): EditorState {
  const angle = skewAngleFor(d.edge, d.box, alongEdge(d.edge, d.start, input.p), input.shift);
  const skewHint = { angle: (angle * 180) / Math.PI, at: input.p, center: boxCenter(d.box), quad: skewedCorners(d.box, d.edge, angle) };
  return { ...st, session: preview(st.session, skewAnchors(d.before, d.refs, { edge: d.edge, box: d.box, angle })), skewHint };
}

/** Is the drag one of the selection box's (scale, skew, rotate)? */
export function isBoxDrag(d: { kind: string }): d is ScaleDrag | SkewDrag | RotateDrag {
  return d.kind === "scale" || d.kind === "skew" || d.kind === "rotate";
}

/** The selection box's drags: scale, skew, or rotate about the box centre (Shift: 15° steps). */
export function boxMove(st: EditorState, d: ScaleDrag | SkewDrag | RotateDrag, input: PointerInput): EditorState {
  if (d.kind === "scale") return scaleMove(st, d, input);
  if (d.kind === "skew") return skewMove(st, d, input);
  return { ...st, session: preview(st.session, rotateAnchors(d.before, d.refs, d.center, rotateAngle(d.center, d.start, input.p, input.shift))) };
}
