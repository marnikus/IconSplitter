// gesture.ts — the editor's pointer and key rules (2026-11-06), as a pure state
// machine: the component turns DOM events into inputs (point in path units,
// modifiers, units per screen pixel) and stores what comes back. A drag
// recomputes from the model at its start and becomes ONE undo step on release.
//
// Select: click selects, drag moves (anchor, handle, segment), empty drag is a
// marquee, Ctrl+click toggles smooth/corner, Alt on a smooth handle breaks the
// mirror, Shift snaps the grabbed anchor, Alt+click on a line removes that one
// segment (the rest stays), double-click selects a whole line (Shift adds it, Alt excludes it), Ctrl+A selects everything, dragging a box edge along itself skews the group by angle about its centre, Alt+Shift+click removes the part between the two
// crossings around the click (hover shows it). Draw: empty click adds (a drag pulls
// a smooth pair), segment click inserts; with no line active a line END is
// picked up and drawn on (either end), the active line's other end closes it,
// another open end joins (drawgesture.ts, 2026-11-26). Alt + drag on a shape moves a copy (altcopy.ts). Keys: Delete, Esc, Enter, Ctrl+Z / Ctrl+Y.

import { groupRefs, matesOf, withMates } from "./groups";
import { paintedPieceAt } from "./fill";
import { anchorsInRect, snapPoint, type Hit, type Snap } from "./hit";
import { hitOf } from "./hitof";
import { pickModel } from "./isolate";
import { cutRegionAt, cutStretchAt, lineStretchHit, removeAt } from "./linegesture";
import { nextIndex, type AnchorRef, type PathModel, type Pt } from "./model";
import { breakSmooth, insertOnSegment, moveAnchors, moveHandle, pullHandles, toggleSmooth } from "./ops";
import { drawDown, type DrawDrag } from "./drawgesture";
import { commit, preview, type EditSession } from "./session";
import { rotateAnchors, rotateAngle, scaleAnchors, scaleFor, type Box, type BoxHandleId } from "./scale";
import { boxCursorAt, boxTargetAt } from "./boxtarget";
import { alongEdge, boxCenter, skewAngleFor, skewAnchors, skewedCorners, type SkewEdge } from "./skew";
import { HIT_PX } from "./hitpx";
import { afterPress, afterRelease, pressAmong } from "./pickdrag";
import { linePressSub, pressLine } from "./strokepress";
import { armCopy, pickedObject, startCopy, type CopyDrag } from "./altcopy";

export interface PointerInput {
  p: Pt;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  /** Path units per screen pixel — hit radii are pixels. */
  unitsPerPx: number;
  /** The icon path ("object") under the pointer, when the click landed on one. */
  target?: number | null;
  /** How far (screen px) from a shape a single click still picks it — Edit settings; HIT_PX.pick when absent. */
  pickPx?: number;
  /** The event's time (ms): quick clicks that make a double-click are told apart by it. */
  time?: number;
}

type Drag =
  | { kind: "anchors"; before: PathModel; refs: AnchorRef[]; grab: AnchorRef; start: Pt; grabStart: Pt; minMove?: number; /** The selection a release without a move makes (pickdrag.ts). */ still?: Pick<EditSession, "objects" | "selection">; /** What undo goes back to when it is not `before` (an Alt + drag copy: the model before the copy). */ undoTo?: PathModel }
  | CopyDrag
  | { kind: "handle"; before: PathModel; base: PathModel; ref: AnchorRef; side: "in" | "out" }
  | { kind: "marquee"; start: Pt; objects: number[]; base: AnchorRef[]; mode: SelectMode }
  | DrawDrag
  | { kind: "scale"; before: PathModel; refs: AnchorRef[]; handle: BoxHandleId; box: Box; start: Pt }
  | { kind: "rotate"; before: PathModel; refs: AnchorRef[]; center: Pt; start: Pt }
  | { kind: "skew"; before: PathModel; refs: AnchorRef[]; edge: SkewEdge; box: Box; start: Pt };

/** How a click or box changes the anchor selection: plain replaces, Shift adds, Alt removes. */
export type SelectMode = "replace" | "add" | "remove";
const modeOf = (input: PointerInput): SelectMode => (input.alt ? "remove" : input.shift ? "add" : "replace");

export interface EditorState {
  session: EditSession;
  drag: Drag | null;
  /** The Shift-snap target shown while dragging. */
  snap: Snap | null;
  marquee: { a: Pt; b: Pt } | null;
  /** When the last arrow-key nudge happened: a quick burst is one undo step (keys.ts). */
  nudgeAt?: number;
  /** Alt + Shift over a line: the stretch between its two crossings a click would remove (drawn red). */
  cutHint?: Pt[] | null;
  /** Alt + Shift over a FILLED area: the closed outline a click would cut out (drawn red, 2026-11-20). */
  cutRegionHint?: Pt[] | null;
  /** While a box edge is dragged: the angle (degrees), the pointer, the fixed centre and the skewed box (drawn by the overlay). */
  skewHint?: { angle: number; at: Pt; center: Pt; quad: Pt[] } | null;
  /** The last Alt + click that removed a segment: when it was and the session before it (an Alt + double-click undoes it). */
  lineCut?: { at: number; before: EditSession } | null;
  /** The session at the press of a drag: a selection it changed is an undo step on release (pickdrag.ts). */
  pickFrom?: EditSession;
}

export { HIT_PX } from "./hitpx"; // hit radii in screen pixels
export { scaleBoxOf } from "./boxtarget";

/** The cursor a hover should show over the selection box (rotate / resize), or null. */
export function cursorAt(st: EditorState, input: PointerInput): string | null {
  return st.drag === null && !(input.alt && input.shift) ? boxCursorAt(st.session, input.p, input.unitsPerPx) : null;
}

/** A press on the box: the knob or a corner zone starts a rotation, a handle a scale drag, an edge a distortion. */
function scaleDown(st: EditorState, input: PointerInput): EditorState | null {
  const t = boxTargetAt(st.session, input.p, input.unitsPerPx);
  if (t === null) return null;
  const { box } = t;
  const base = { before: st.session.model, refs: st.session.selection, start: input.p };
  if (t.kind === "skew") return { ...st, drag: { kind: "skew", ...base, edge: t.edge, box } };
  if (t.kind === "rotate") return { ...st, drag: { kind: "rotate", ...base, center: { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 } } };
  return { ...st, drag: { kind: "scale", ...base, handle: t.handle, box } };
}

/** Corner: free; edge: one direction; Shift keeps the proportions. */
function scaleMove(st: EditorState, d: Extract<Drag, { kind: "scale" }>, input: PointerInput): EditorState {
  const f = scaleFor(d.handle, d.box, { dx: input.p.x - d.start.x, dy: input.p.y - d.start.y }, input.shift);
  return withSession(st, preview(st.session, scaleAnchors(d.before, d.refs, f)));
}

/** An edge drag: skew by the angle the pointer's travel asks for (Shift: 15° steps), and say so. */
function skewMove(st: EditorState, d: Extract<Drag, { kind: "skew" }>, input: PointerInput): EditorState {
  const angle = skewAngleFor(d.edge, d.box, alongEdge(d.edge, d.start, input.p), input.shift);
  const skewHint = { angle: (angle * 180) / Math.PI, at: input.p, center: boxCenter(d.box), quad: skewedCorners(d.box, d.edge, angle) };
  return { ...withSession(st, preview(st.session, skewAnchors(d.before, d.refs, { edge: d.edge, box: d.box, angle }))), skewHint };
}

export function editorState(session: EditSession): EditorState {
  return { session, drag: null, snap: null, marquee: null };
}

const at = (m: PathModel, r: AnchorRef): Pt => m.subs[r.sub].anchors[r.i];
const hasRef = (list: readonly AnchorRef[], r: AnchorRef): boolean => list.some((x) => x.sub === r.sub && x.i === r.i);
const withSession = (st: EditorState, session: EditSession): EditorState => ({ ...st, session });

export function pointerDown(st: EditorState, input: PointerInput): EditorState {
  const next = pressDown(st, input);
  return afterPress(st.session, next.cutHint || next.cutRegionHint ? { ...next, cutHint: null, cutRegionHint: null } : next);
}

function pressDown(st: EditorState, input: PointerInput): EditorState {
  if (st.session.tool === "select" && input.alt && input.shift) {
    const lineHit = lineStretchHit(st.session, input);
    if (lineHit !== null) return cutStretchAt(st, lineHit);
    const cut = cutRegionAt(st, input.p);
    if (cut !== st) return cut;
  }
  const scaling = scaleDown(st, input);
  if (scaling !== null) return scaling;
  const hit = hitOf(st.session, input);
  if (st.session.tool === "draw") return drawDown(st, input, hit);
  const plain = selectDown(st, input, hit);
  return armCopy(st, input, hit, afterPress(st.session, plain)) ?? plain;
}

/** A click on a path: it alone becomes the selection; with Shift it is added or removed. */
function selectObject(s: EditSession, target: number, additive: boolean): EditSession {
  const mates = matesOf(s.model, target); // a grouped shape brings its group (2026-11-28), with all its points (2026-11-29)
  const refs = groupRefs(s.model, target) ?? [];
  if (!additive) return { ...s, objects: mates, selection: refs, active: null };
  const objects = s.objects.includes(target) ? s.objects.filter((o) => !mates.includes(o)) : withMates(s.model, [...s.objects, target]);
  const selection = [...s.selection, ...refs.filter((r) => !hasRef(s.selection, r))].filter((r) => objects.includes(s.model.subs[r.sub]?.owner ?? -1));
  return { ...s, objects, selection, active: null };
}

function pressPaint(st: EditorState, s: EditSession, target: number | null, input: PointerInput): EditorState | null {
  const next = target === null ? s : selectObject(s, target, input.shift);
  const piece = input.shift ? null : paintedPieceAt({ ...next, model: pickModel(next) }, input.p, target);
  if (piece === null) return target === null ? null : withSession(st, next);
  const group = groupRefs(next.model, next.model.subs[piece[0].sub].owner); // a grouped shape drags its whole group
  const alone = { ...next, selection: group ?? [], active: null };
  const among = pressAmong(st, input, piece[0], alone); // one of several selected objects drags them all
  if (among !== null) return among;
  const drag = { ...anchorDrag(next.model, group ?? piece, piece[0], input.p), minMove: HIT_PX.pull * input.unitsPerPx };
  return { ...st, session: alone, drag };
}

function selectDown(st: EditorState, input: PointerInput, hit: Hit): EditorState {
  const line = linePressSub(st.session, input, hit); if (line !== null) return pressLine(st, input, line); // a stroke line is its own object (2026-11-23)
  if (hit.kind !== "none") return pressOn(st, input, hit);
  const s = st.session;
  const mode = modeOf(input);
  const paint = mode === "remove" ? null : pressPaint(st, s, pickedObject(s, input), input);
  if (paint !== null) return paint;
  const base = mode === "replace" ? [] : s.selection;
  return { ...st, session: { ...s, selection: base }, drag: { kind: "marquee", start: input.p, objects: s.objects, base, mode }, marquee: null };
}

/** A press on something: Alt on a line removes it, Ctrl toggles a point / inserts on a line, a handle starts a handle drag, else a move. */
function pressOn(st: EditorState, input: PointerInput, hit: Exclude<Hit, { kind: "none" }>): EditorState {
  const s = st.session;
  if (hit.kind === "handle") {
    const base = input.alt ? breakSmooth(s.model, hit.ref) : s.model;
    return { ...st, session: preview(s, base), drag: { kind: "handle", before: s.model, base, ref: hit.ref, side: hit.side } };
  }
  if (input.alt && hit.kind === "segment") return input.shift ? cutStretchAt(st, hit) : removeAt(st, hit, input.time);
  if (input.ctrl) {
    return hit.kind === "segment" ? insertAt(st, hit) : withSession(st, { ...commit(s, toggleSmooth(s.model, hit.ref)), selection: [hit.ref] });
  }
  return grab(st, input, hit);
}

const sameRef = (a: AnchorRef, b: AnchorRef): boolean => a.sub === b.sub && a.i === b.i;

/** The box's anchors applied by mode: replace, add to (Shift) or remove from (Alt) the selection at its start. */
function boxSelection(d: Extract<Drag, { kind: "marquee" }>, inRect: AnchorRef[]): AnchorRef[] {
  if (d.mode === "replace") return inRect;
  if (d.mode === "remove") return d.base.filter((r) => !inRect.some((x) => sameRef(x, r)));
  return [...d.base, ...inRect.filter((r) => !d.base.some((x) => sameRef(x, r)))];
}

/** The boxed points, and every point of the groups they touch. */
function withGroupPoints(m: PathModel, boxed: AnchorRef[]): AnchorRef[] {
  const owners = [...new Set(boxed.map((r) => m.subs[r.sub].owner))];
  const more = owners.flatMap((o) => groupRefs(m, o) ?? []);
  return [...boxed, ...more.filter((r) => !boxed.some((x) => sameRef(x, r)))];
}

/** The marquee takes anchors of every path inside it (Shift adds, Alt removes) and selects the paths it adds. */
function marqueeMove(st: EditorState, d: Extract<Drag, { kind: "marquee" }>, p: Pt): EditorState {
  const s = st.session;
  const boxed = anchorsInRect(pickModel(s), d.start, p);
  const inRect = (s.model.groups ?? []).length === 0 ? boxed : withGroupPoints(s.model, boxed);
  const selection = boxSelection(d, inRect);
  const owners = d.mode === "remove" ? [] : inRect.map((r) => s.model.subs[r.sub].owner).filter((o): o is number => o !== undefined);
  const objects = withMates(s.model, [...d.objects, ...owners]);
  return { ...st, marquee: { a: d.start, b: p }, session: { ...s, selection, objects } };
}

/** The selection a press on an anchor makes: Alt removes it, Shift adds it, plain keeps a selection that holds it. */
function pressSelection(selection: AnchorRef[], ref: AnchorRef, mode: SelectMode): AnchorRef[] {
  if (mode === "remove") return selection.filter((r) => !sameRef(r, ref));
  if (hasRef(selection, ref)) return selection;
  return mode === "add" ? [...selection, ref] : [ref];
}

/** Press on an anchor (Shift adds it, Alt removes it — no move) or a segment (its two anchors): starts a move. */
function grab(st: EditorState, input: PointerInput, hit: Extract<Hit, { kind: "anchor" | "segment" }>): EditorState {
  const s = st.session;
  const p = input.p;
  if (hit.kind === "anchor") {
    const mode = modeOf(input);
    const selection = pressSelection(s.selection, hit.ref, mode);
    if (mode === "remove") return withSession(st, { ...s, selection });
    return { ...st, session: { ...s, selection }, drag: anchorDrag(s.model, selection, hit.ref, p) };
  }
  const j = nextIndex(s.model.subs[hit.sub], hit.i) ?? hit.i;
  const refs = [{ sub: hit.sub, i: hit.i }, { sub: hit.sub, i: j }];
  // a line of the selection drags the whole selection, like one of its anchors (2026-11-06)
  const held = refs.find((r) => hasRef(s.selection, r));
  if (held !== undefined) return { ...st, drag: anchorDrag(s.model, s.selection, held, p) };
  // Shift adds the line's two points to the selection (2026-11-10), a plain press replaces it
  const next = input.shift ? [...s.selection, ...refs.filter((r) => !hasRef(s.selection, r))] : refs;
  return { ...st, session: { ...s, selection: next }, drag: anchorDrag(s.model, next, refs[0], p) };
}

function anchorDrag(model: PathModel, refs: AnchorRef[], grab: AnchorRef, start: Pt): Drag {
  const g = at(model, grab);
  return { kind: "anchors", before: model, refs, grab, start, grabStart: { x: g.x, y: g.y } };
}

/** Shift: the grabbed anchor snaps (to the drag-start model); every selected anchor moves by the same delta. */
function anchorMove(st: EditorState, d: Extract<Drag, { kind: "anchors" }>, input: PointerInput): EditorState {
  let dx = input.p.x - d.start.x;
  let dy = input.p.y - d.start.y;
  if (d.minMove !== undefined && Math.hypot(dx, dy) <= d.minMove) return st;
  const snap = input.shift
    ? snapPoint(d.before, { x: d.grabStart.x + dx, y: d.grabStart.y + dy }, d.grab, HIT_PX.snap * input.unitsPerPx)
    : null;
  if (snap !== null) { dx = snap.pt.x - d.grabStart.x; dy = snap.pt.y - d.grabStart.y; }
  const drag = d.minMove === undefined ? d : { ...d, minMove: undefined };
  return { ...st, drag, snap, session: preview(st.session, moveAnchors(d.before, d.refs, dx, dy)) };
}

export function pointerMove(st: EditorState, input: PointerInput): EditorState {
  const d = st.drag;
  if (d === null) return st;
  if (d.kind === "anchors") return anchorMove(st, d, input);
  if (d.kind === "scale") return scaleMove(st, d, input);
  if (d.kind === "skew") return skewMove(st, d, input);
  if (d.kind === "rotate") return withSession(st, preview(st.session, rotateAnchors(d.before, d.refs, d.center, rotateAngle(d.center, d.start, input.p, input.shift))));
  if (d.kind === "handle") return withSession(st, preview(st.session, moveHandle(d.base, d.ref, d.side, input.p)));
  if (d.kind === "marquee") return marqueeMove(st, d, input.p);
  if (d.kind === "copy") return copyMove(st, d, input);
  const a = at(d.base, d.ref);
  const far = Math.hypot(input.p.x - a.x, input.p.y - a.y) > HIT_PX.pull * input.unitsPerPx;
  return withSession(st, preview(st.session, far ? pullHandles(d.base, d.ref, input.p, d.back) : d.base));
}

/** Alt + drag (altcopy.ts): past the drag distance the copies are made, then they move like a selection drag. */
function copyMove(st: EditorState, d: CopyDrag, input: PointerInput): EditorState {
  const made = startCopy(st.session, d, input.p);
  if (made === null) return st;
  const drag = { ...anchorDrag(made.session.model, made.refs, made.refs[0], d.start), undoTo: st.session.model } as Drag;
  return anchorMove({ ...st, session: made.session, drag }, drag as Extract<Drag, { kind: "anchors" }>, input);
}

/** Release: the gesture becomes one undo step (a plain click changed nothing and records nothing). */
export function pointerUp(st: EditorState): EditorState {
  const d = st.drag;
  if (d?.kind === "copy") return d.fallback.drag === null ? d.fallback : pointerUp(d.fallback); // Alt + click: as before
  const cleared = { ...st, drag: null, snap: null, marquee: null, skewHint: null };
  if (d === null || d.kind === "marquee") return afterRelease(st, cleared);
  return afterRelease(st, { ...cleared, session: commit(st.session, st.session.model, d.kind === "anchors" ? d.undoTo ?? d.before : d.before) });
}

/** Ctrl + click on a line (2026-11-06): an anchor is inserted there (the shape is kept). */
function insertAt(st: EditorState, hit: Extract<Hit, { kind: "segment" }>): EditorState {
  const ins = insertOnSegment(st.session.model, hit.sub, hit.i, hit.t);
  return ins === null ? st : withSession(st, { ...commit(st.session, ins.model), selection: [ins.ref] });
}
export { clearEditClipboard, keyDown, type KeyInput } from "./keys";
export { cutRegionAt, doubleClick, hoverAt } from "./linegesture";
