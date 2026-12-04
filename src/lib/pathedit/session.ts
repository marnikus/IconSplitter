// session.ts — one short-lived edit session on one path (2026-11-06): the
// untouched original, the working model, the session's own undo / redo (thrown
// away by Cancel), the selection, the tool and Draw's open subpath. Finish is
// allowed only when the working copy differs from the original. Pure.
//
// ONE timeline (2026-12-04, user: a curve-handle change was skipped by Ctrl+Z):
// edits (`undo` / `redo`, models) and selection changes (`picks` / `repicks`)
// are steps of one history. Each selection step is placed by `edits` — the
// number of edits applied since the session began, never capped — so the order
// stays right once the 50-step cap drops old edits (it used to be placed by the
// capped stack's length: past 50 edits every selection looked newer than every
// edit, and Ctrl+Z went back through selections while the curve stayed).

import { cloneModel, MODEL_EXTRAS, toPathData, type AnchorRef, type PathModel } from "./model";
import type { TransformMode } from "./transform";

/** "eyedrop" (2026-11-30, I): a click copies the colour there onto the selected shapes (useEditFill.ts). */
export type Tool = "select" | "draw" | "fill" | "eyedrop";

/** The session's own undo / redo depth: local to the session, gone on Finish or Cancel. */
export const MAX_SESSION_HISTORY = 50;
function capped<T>(list: T[]): T[] { return list.slice(-MAX_SESSION_HISTORY); }

/** A change of the selection alone, as an undo step (2026-11-29): the selection BEFORE it, made when `at` edits had been applied (`EditSession.edits`). */
export interface PickStep { at: number; objects: number[]; selection: AnchorRef[] }

export interface EditSession {
  original: PathModel;
  model: PathModel;
  undo: PathModel[];
  redo: PathModel[];
  selection: AnchorRef[];
  tool: Tool;
  /** Draw's open subpath that new clicks extend; null = the next click starts one. */
  active: number | null;
  /** The active line grows at its FIRST anchor when this equals `active` (Draw picked up its start, 2026-11-26). */
  activeStart?: number | null;
  /** The selected objects (icon paths): only their anchors are drawn and editable; all paths snap. */
  objects: number[];
  /** The selection changes that can be undone / redone, in order with the edits (`PickStep.at`). */
  picks?: PickStep[];
  /** Edits applied since the session began (commit / record / redo +1, undo -1), never capped: where a selection step sits. */
  edits?: number;
  repicks?: PickStep[];
  /** Transform mode (transform.ts, Ctrl+T): where its anchor point sits in the box; absent = the mode is off. */
  transform?: TransformMode;
  /** Isolate mode (isolate.ts): the objects that cannot be picked while it is on; absent = the mode is off. */
  locked?: number[];
}

export function newSession(model: PathModel, objects: number[] = []): EditSession {
  return { original: cloneModel(model), model: cloneModel(model), undo: [], redo: [], selection: [], tool: "select", active: null, objects, edits: 0 };
}

/** Where the session is on the timeline: edits applied since it began (an older session: its stack's length). */
const placeOf = (s: EditSession): number => s.edits ?? s.undo.length;

/** Can subpath `sub` be hit and edited — does it belong to a selected object? Unowned subpaths always can. */
export function editableSub(s: EditSession, sub: number): boolean {
  const owner = s.model.subs[sub]?.owner;
  return owner === undefined || s.objects.includes(owner);
}

/** A finished step: `before` goes on the undo stack (the model when the gesture began). */
export function commit(s: EditSession, next: PathModel, before: PathModel = s.model): EditSession {
  const model = keepOrder(s.model, next);
  if (sameDrawing(model, before)) return { ...s, model };
  return { ...s, model, undo: capped([...s.undo, before]), redo: [], edits: placeOf(s) + 1, ...noRepicks(s) };
}

/** A new step drops the selections that could be redone. */
const noRepicks = (s: EditSession): Partial<EditSession> => ((s.repicks ?? []).length === 0 ? {} : { repicks: [] });

const sameRefs = (a: readonly AnchorRef[], b: readonly AnchorRef[]): boolean => a.length === b.length && a.every((r, k) => r.sub === b[k].sub && r.i === b[k].i);
const samePick = (a: EditSession, b: EditSession): boolean =>
  a.objects.length === b.objects.length && a.objects.every((o, k) => o === b.objects[k]) && sameRefs(a.selection, b.selection);

/**
 * Selecting is part of undo (2026-11-29): when `after` differs from `before`
 * only by what is selected — no edit, no undo / redo in between — the old
 * selection goes on the undo history as a step of its own.
 */
export function recordPick(before: EditSession, after: EditSession): EditSession {
  const steps = (s: EditSession): string => `${placeOf(s)}:${s.undo.length}:${(s.picks ?? []).length}`;
  if (after.model !== before.model || steps(after) !== steps(before) || samePick(before, after)) return after;
  const picks = capped([...(after.picks ?? []), { at: placeOf(after), objects: before.objects, selection: before.selection }]);
  return { ...after, picks, repicks: [] };
}

/** The session with the selection of `step`, and the step that takes it back again. */
function repicked(s: EditSession, step: PickStep): { session: EditSession; back: PickStep } {
  return { session: { ...s, objects: step.objects, selection: step.selection, active: null }, back: { at: step.at, objects: s.objects, selection: s.selection } };
}

/**
 * A finished step that changes which object the lines belong to, not how they
 * are drawn (Combine, 2026-11-29): `commit` would see no difference, so it is
 * always recorded as one undo step.
 */
export function record(s: EditSession, next: PathModel): EditSession {
  return { ...s, model: keepOrder(s.model, next), undo: capped([...s.undo, s.model]), redo: [], edits: placeOf(s) + 1, ...noRepicks(s) };
}

/** An edit builds its model from the subpaths alone: the layer order the session had stays (2026-11-27). */
export function keepOrder(prev: PathModel, next: PathModel): PathModel {
  const keep: Partial<PathModel> = {};
  for (const k of MODEL_EXTRAS) if (next[k] === undefined && prev[k] !== undefined) Object.assign(keep, { [k]: prev[k] });
  return Object.keys(keep).length === 0 ? next : { ...next, ...keep };
}

/** The fills (colours set, shapes added) and the groups a model carries, as one comparable text. */
export function paintKey(m: PathModel): string {
  const sorted = (r: Record<number, string> | undefined) => Object.entries(r ?? {}).sort(([a], [b]) => Number(a) - Number(b));
  const parts = [sorted(m.paint), m.adds ?? [], sorted(m.rules), [...(m.nostroke ?? [])].sort((a, b) => a - b), m.groups ?? [], sorted(m.strokes)];
  return parts.every((p) => p.length === 0) ? "" : JSON.stringify(parts);
}

/** The point types (smooth / broken / corner): a change of type alone is an edit too (Alt on a smooth handle, 2026-12-04). */
const modesOf = (m: PathModel): string => m.subs.map((s) => s.anchors.map((a) => a.mode[0]).join("")).join("|");

/** Nothing a step could change differs: the drawing, the layer order, the paint and groups, the point types. */
function sameDrawing(a: PathModel, b: PathModel): boolean {
  return toPathData(a, 4) === toPathData(b, 4) && sameOrder(a, b) && paintKey(a) === paintKey(b) && modesOf(a) === modesOf(b);
}

function sameOrder(a: PathModel, b: PathModel): boolean {
  const x = a.order ?? [], y = b.order ?? [];
  const n = Math.max(x.length, y.length);
  for (let k = 0; k < n; k++) if ((x[k] ?? k) !== (y[k] ?? k)) return false;
  return true;
}

/** A step still in progress (a drag): shown, not yet on the undo stack. */
export function preview(s: EditSession, model: PathModel): EditSession {
  return { ...s, model: keepOrder(s.model, model) };
}

/** Ctrl+Z: the newest step of the timeline goes back — a selection made after the last edit, else that edit. */
export function undoSession(s: EditSession): EditSession {
  const pick = s.picks?.at(-1);
  const prev = s.undo[s.undo.length - 1];
  if (pick !== undefined && (pick.at >= placeOf(s) || prev === undefined)) {
    const { session, back } = repicked(s, pick);
    return { ...session, picks: s.picks?.slice(0, -1), repicks: [...(s.repicks ?? []), back] };
  }
  if (prev === undefined) return s;
  return { ...s, model: prev, undo: s.undo.slice(0, -1), redo: capped([...s.redo, s.model]), edits: placeOf(s) - 1, selection: [], active: null };
}

/** Ctrl+Shift+Z / Ctrl+Y: the step undone last comes back — a selection made before the next edit, else that edit. */
export function redoSession(s: EditSession): EditSession {
  const pick = s.repicks?.at(-1);
  if (pick !== undefined && (pick.at <= placeOf(s) || s.redo.length === 0)) {
    const { session, back } = repicked(s, pick);
    return { ...session, repicks: s.repicks?.slice(0, -1), picks: [...(s.picks ?? []), back] };
  }
  const next = s.redo[s.redo.length - 1];
  if (next === undefined) return s;
  return { ...s, model: next, redo: s.redo.slice(0, -1), undo: capped([...s.undo, s.model]), edits: placeOf(s) + 1, selection: [], active: null };
}

/** Switching tools keeps the anchors and the selection. */
export function setTool(s: EditSession, tool: Tool): EditSession {
  return { ...s, tool, active: tool === "select" ? null : s.active };
}

/** Finish is offered only when the written path would change. */
export function isDirty(s: EditSession): boolean {
  return toPathData(s.model) !== toPathData(s.original) || !sameOrder(s.model, s.original) || paintKey(s.model) !== paintKey(s.original);
}
