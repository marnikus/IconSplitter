// keys.ts — the SVG edit mode's keyboard rules (2026-11-06), split from
// gesture.ts: Delete (points: keep the line joined; none picked: the selected shapes, whole) / Ctrl+Delete (break it), Esc,
// Enter (= Finish), Ctrl+A (select all), Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y on the session's history,
// and Ctrl+C / Ctrl+V with a clipboard that outlives a session. Pure apart from
// that clipboard.

import { copyPieces, cutPieces, pastePieces } from "./clipboard";
import type { EditorState } from "./gesture";
import { pickModel } from "./isolate";
import { ownersOf, type PathModel, type SubPath } from "./model";
import { breakAtAnchors, deleteAnchors, moveAnchors } from "./ops";
import { removeObjects } from "./remove";
import { commit, keepOrder, recordPick, redoSession, undoSession, type EditSession } from "./session";
import { leaveTransform, retakeTransform, transformPivot } from "./transform";

const withSession = (st: EditorState, session: EditSession): EditorState => ({ ...st, session });

export interface KeyInput { key: string; ctrl: boolean; shift: boolean; /** The key is held down: this is one of its repeats. */ repeat?: boolean }

/** Delete: the picked points; with none picked the selected shapes, whole (2027-01-01) — but a held key never runs on from a point to its shape. */
function removeSelected(s: EditSession, held: boolean): EditSession {
  if (s.selection.length > 0) return { ...commit(s, deleteAnchors(s.model, s.selection)), selection: [], active: null };
  return held ? s : removeObjects(s);
}

/** Ctrl + Delete: the line breaks at the selected points. */
const breakSelected = (s: EditSession): EditSession =>
  (s.selection.length === 0 ? s : { ...commit(s, breakAtAnchors(s.model, s.selection)), selection: [], active: null });

/** Ctrl + A (2026-11-10): every object on the artboard and all their anchors; the selection is not an edit, so no undo step. */
function selectAll(s: EditSession): EditSession {
  const seen = pickModel(s); // isolate mode: only what is not locked
  const selection = seen.subs.flatMap((sub, si) => sub.anchors.map((_, i) => ({ sub: si, i })));
  return { ...s, objects: ownersOf({ subs: seen.subs.filter((sub) => sub.anchors.length > 0) }), selection, active: null };
}

/** Esc ends a draw in progress, else clears the selected anchors, else the selected paths. */
function escape(s: EditSession): EditSession {
  if (transformPivot(s) !== null) return leaveTransform(s); // transform mode ends first; the selection stays
  if (s.active !== null) return { ...s, active: null };
  return s.selection.length > 0 ? { ...s, selection: [] } : { ...s, objects: [] };
}

// Copy / paste (2026-11-06): the clipboard outlives a session, so a piece copied
// from one SVG pastes into the next one.
let clipboard: SubPath[] = [];
/** The session the clipboard was filled in (its untouched original): there, a piece's object number is still its object. */
let clipboardFrom: PathModel | null = null;

/** Tests start from an empty clipboard. */
export function clearEditClipboard(): void { clipboard = []; clipboardFrom = null; }

/** Ctrl+C: the selected runs become the clipboard (nothing selected keeps it). */
function copySelected(s: EditSession): EditSession {
  const pieces = copyPieces(s.model, s.selection);
  if (pieces.length > 0) { clipboard = pieces; clipboardFrom = s.original; }
  return s;
}

/** Ctrl+X (2026-11-29): the selected runs go to the clipboard and out of the drawing — one undo step. */
function cutSelected(s: EditSession): EditSession {
  if (copyPieces(s.model, s.selection).length === 0) return s;
  return { ...commit(copySelected(s), cutPieces(s.model, s.selection)), selection: [], active: null };
}

/** Is `owner` an object of this model — a file shape, or one the session made? */
const isObject = (m: PathModel, owner: number | undefined): owner is number =>
  owner !== undefined && (owner < (m.count ?? 0) || (m.adds ?? []).some((a) => a.owner === owner));

/**
 * Ctrl+V: the clipboard pasted exactly where it was copied, as a NEW object of its own, selected — one undo step.
 * It is drawn like the object it was copied from; in another SVG, like the first selected object.
 */
function pasteClipboard(s: EditSession): EditSession {
  if (clipboard.length === 0) return s;
  const own = clipboardFrom === s.original && isObject(s.model, clipboard[0].owner);
  const from = own ? clipboard[0].owner : s.objects[0];
  const pieces = own ? clipboard : clipboard.map((p) => ({ anchors: p.anchors, closed: p.closed }));
  const pasted = pastePieces(s.model, pieces, isObject(s.model, from) ? from : undefined);
  const objects = pasted.owner === null ? s.objects : [pasted.owner]; // the new object alone: the one it came from is not picked with it
  return { ...commit(s, pasted.model), objects, selection: pasted.selection, active: null };
}

/** Arrow keys (2026-11-06): the selected points move 1 icon unit, Shift 10. */
const ARROWS: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
/** Presses closer together than this are one burst — one undo step. */
const NUDGE_BURST_MS = 800;

/** An arrow with points selected nudges them; null when the key is not that. */
function arrowKey(st: EditorState, k: KeyInput, key: string): EditorState | null {
  const arrow = k.ctrl ? undefined : ARROWS[key];
  return arrow === undefined || st.session.selection.length === 0 ? null : nudge(st, arrow, k.shift ? 10 : 1);
}

function nudge(st: EditorState, [dx, dy]: [number, number], step: number): EditorState {
  const s = st.session;
  const now = Date.now();
  const moved = moveAnchors(s.model, s.selection, dx * step, dy * step);
  // a burst joins only the step the last nudge made: an undo, a click or any edit in between starts a new one (2026-12-04)
  const inBurst = st.nudged === s && st.nudgeAt !== undefined && now - st.nudgeAt < NUDGE_BURST_MS && s.undo.length > 0;
  const session = inBurst ? { ...s, model: keepOrder(s.model, moved), redo: [] } : commit(s, moved);
  return { ...st, nudgeAt: now, nudged: session, session };
}

/** One entry per key (with Ctrl, without): adding a key never deepens a branch chain. */
const CTRL_KEYS: Record<string, (s: EditSession, shift: boolean) => EditSession> = {
  z: (s, shift) => retakeTransform(shift ? redoSession(s) : undoSession(s)), // transform mode keeps its box (2026-12-04)
  y: (s) => retakeTransform(redoSession(s)),
  a: (s) => selectAll(s),
  c: (s) => copySelected(s),
  x: (s) => cutSelected(s),
  v: (s) => pasteClipboard(s),
  delete: (s) => breakSelected(s),
  backspace: (s) => breakSelected(s),
};
const PLAIN_KEYS: Record<string, (s: EditSession, held: boolean) => EditSession> = { delete: removeSelected, backspace: removeSelected, escape };

/** Keys: what they did, whether the editor used them, and whether Enter asked to finish. A key that changes only the selection (Esc, Ctrl+A) is an undo step. */
export function keyDown(st: EditorState, k: KeyInput): { state: EditorState; handled: boolean; finish: boolean } {
  const r = pressKey(st, k);
  return r.state.session === st.session ? r : { ...r, state: withSession(r.state, recordPick(st.session, r.state.session)) };
}

function pressKey(st: EditorState, k: KeyInput): { state: EditorState; handled: boolean; finish: boolean } {
  const key = k.key.toLowerCase();
  const nudged = arrowKey(st, k, key);
  if (nudged !== null) return { state: nudged, handled: true, finish: false };
  if (!k.ctrl && key === "enter") { // in transform mode Enter only ends it (2026-12-04)
    return transformPivot(st.session) === null ? { state: st, handled: true, finish: true } : { state: withSession(st, leaveTransform(st.session)), handled: true, finish: false };
  }
  const ctrl = k.ctrl ? CTRL_KEYS[key] : undefined;
  if (ctrl !== undefined) return { state: withSession(st, ctrl(st.session, k.shift)), handled: true, finish: false };
  const plain = k.ctrl ? undefined : PLAIN_KEYS[key];
  if (plain !== undefined) return { state: withSession(st, plain(st.session, k.repeat === true)), handled: true, finish: false };
  return { state: st, handled: false, finish: false };
}
