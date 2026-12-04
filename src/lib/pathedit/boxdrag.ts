// boxdrag.ts — the selection box's presses and drags (moved out of gesture.ts,
// 2026-11-30): corner = free, edge = one direction, Shift keeps the
// proportions; an edge dragged along itself skews by angle (Shift: 15° steps).
// Transform mode (transform.ts, Ctrl+T, 2026-12-04): the anchor point is
// dragged, rotation turns around it, Shift + a handle scales evenly about it,
// and a press inside the box moves the whole selection. Pure.

import type { EditorState, PointerInput } from "./gesture";
import { boxTargetAt } from "./boxtarget";
import { HIT_PX } from "./hitpx";
import type { AnchorRef, PathModel, Pt } from "./model";
import { rotateAnchors, rotateAngle, scaleAnchors, scaleFor, selectionBox, type Box, type BoxHandleId } from "./scale";
import { preview, type EditSession } from "./session";
import { alongEdge, boxCenter, skewAnchors, skewAngleFor, skewedCorners, type SkewEdge } from "./skew";
import { pivotScale, snapPivot, transformPivot, withPivot } from "./transform";

/** `pivot`: transform mode's anchor point — Shift scales evenly about it. */
export interface ScaleDrag { kind: "scale"; before: PathModel; refs: AnchorRef[]; handle: BoxHandleId; box: Box; start: Pt; pivot?: Pt }
export interface RotateDrag { kind: "rotate"; before: PathModel; refs: AnchorRef[]; center: Pt; start: Pt }
export interface SkewDrag { kind: "skew"; before: PathModel; refs: AnchorRef[]; edge: SkewEdge; box: Box; start: Pt }
/** Transform mode: the anchor point dragged (the drawing does not change). */
export interface PivotDrag { kind: "pivot"; before: PathModel; refs: AnchorRef[]; box: Box; start: Pt }

const inside = (b: Box, p: Pt, pad: number): boolean => p.x >= b.x0 - pad && p.x <= b.x1 + pad && p.y >= b.y0 - pad && p.y <= b.y1 + pad;

/** Transform mode: a press inside the box moves the whole selection (the box and its anchor point stay). */
function moveInside(st: EditorState, input: PointerInput): EditorState | null {
  const s = st.session;
  const box = transformPivot(s) === null ? null : selectionBox(s.model, s.selection);
  if (box === null || !inside(box, input.p, HIT_PX.scalePad * input.unitsPerPx)) return null;
  const grab = s.selection[0];
  const a = s.model.subs[grab.sub].anchors[grab.i];
  return { ...st, drag: { kind: "anchors", before: s.model, refs: s.selection, grab, start: input.p, grabStart: { x: a.x, y: a.y } } };
}

/** A press on the box: the anchor point, the knob or a corner zone (rotate), a handle (scale), an edge (skew); in transform mode inside it (move). */
export function boxDown(st: EditorState, input: PointerInput): EditorState | null {
  const s = st.session;
  const t = boxTargetAt(s, input.p, input.unitsPerPx);
  if (t === null) return moveInside(st, input);
  const { box } = t;
  const pivot = transformPivot(s, box);
  const base = { before: s.model, refs: s.selection, start: input.p };
  if (t.kind === "pivot") return { ...st, drag: { kind: "pivot", ...base, box } };
  if (t.kind === "skew") return { ...st, drag: { kind: "skew", ...base, edge: t.edge, box } };
  if (t.kind === "rotate") return { ...st, drag: { kind: "rotate", ...base, center: pivot ?? boxCenter(box) } };
  return { ...st, drag: { kind: "scale", ...base, handle: t.handle, box, ...(pivot === null ? {} : { pivot }) } };
}

/** Corner: free; edge: one direction; Shift keeps the proportions — in transform mode, evenly about the anchor point. */
export function scaleMove(st: EditorState, d: ScaleDrag, input: PointerInput): EditorState {
  const even = d.pivot !== undefined && input.shift;
  const f = even ? pivotScale(d.handle, d.pivot as Pt, d.start, input.p) : scaleFor(d.handle, d.box, { dx: input.p.x - d.start.x, dy: input.p.y - d.start.y }, input.shift);
  return { ...st, session: preview(st.session, scaleAnchors(d.before, d.refs, f)) };
}

/** An edge drag: skew by the angle the pointer's travel asks for (Shift: 15° steps), and say so. */
export function skewMove(st: EditorState, d: SkewDrag, input: PointerInput): EditorState {
  const angle = skewAngleFor(d.edge, d.box, alongEdge(d.edge, d.start, input.p), input.shift);
  const skewHint = { angle: (angle * 180) / Math.PI, at: input.p, center: boxCenter(d.box), quad: skewedCorners(d.box, d.edge, angle) };
  return { ...st, session: preview(st.session, skewAnchors(d.before, d.refs, { edge: d.edge, box: d.box, angle })), skewHint };
}

/** A turn about `d.center`; in transform mode the anchor point stays where it is in the new box. */
function rotateMove(st: EditorState, d: RotateDrag, input: PointerInput): EditorState {
  const turned = rotateAnchors(d.before, d.refs, d.center, rotateAngle(d.center, d.start, input.p, input.shift));
  const session: EditSession = preview(st.session, turned);
  const box = session.transform === undefined ? null : selectionBox(session.model, d.refs);
  return { ...st, session: box === null ? session : withPivot(session, box, d.center) };
}

/** Is the drag one of the selection box's (scale, skew, rotate, the anchor point)? */
export function isBoxDrag(d: { kind: string }): d is ScaleDrag | SkewDrag | RotateDrag | PivotDrag {
  return d.kind === "scale" || d.kind === "skew" || d.kind === "rotate" || d.kind === "pivot";
}

/** The selection box's drags: scale, skew, rotate (Shift: 15° steps), or the anchor point (snapping to the box's points). */
export function boxMove(st: EditorState, d: ScaleDrag | SkewDrag | RotateDrag | PivotDrag, input: PointerInput): EditorState {
  if (d.kind === "scale") return scaleMove(st, d, input);
  if (d.kind === "skew") return skewMove(st, d, input);
  if (d.kind === "pivot") return { ...st, session: withPivot(st.session, d.box, snapPivot(d.box, input.p, HIT_PX.snap * input.unitsPerPx)) };
  return rotateMove(st, d, input);
}
