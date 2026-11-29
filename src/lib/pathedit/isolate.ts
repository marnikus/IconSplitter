// isolate.ts — isolate mode of edit mode (2026-11-29). The key 0 isolates the
// selected objects: every OTHER object of that moment is locked — still drawn
// (dimmed) and still snapped to, but no click, box, Ctrl+A or list row picks
// it. 0 again leaves the mode. The session keeps the locked objects, not the
// isolated ones, so an object made inside the mode (split off, pasted, filled)
// is free. Picking looks at `pickModel`: the model with the locked objects'
// lines taken out (their places in the model stay, so anchor picks stay valid).
// Pure.

import { ownersOf, type PathModel } from "./model";
import type { EditSession } from "./session";

/** Is object `owner` locked out by isolate mode? */
export function isLocked(s: Pick<EditSession, "locked">, owner: number | undefined): boolean {
  return owner !== undefined && (s.locked?.includes(owner) ?? false);
}

/** 0: isolates the selected objects (nothing selected: nothing happens), or leaves isolate mode. */
export function toggleIsolate(s: EditSession): EditSession {
  if (s.locked !== undefined) {
    const out = { ...s };
    delete out.locked;
    return out;
  }
  if (s.objects.length === 0) return s;
  return { ...s, locked: ownersOf(s.model).filter((o) => !s.objects.includes(o)).sort((a, b) => a - b) };
}

const views = new WeakMap<PathModel, { locked: readonly number[]; view: PathModel }>();

/** The model picking looks at: the session's own, without the lines of the locked objects while isolate mode is on. */
export function pickModel(s: Pick<EditSession, "model" | "locked">): PathModel {
  const locked = s.locked;
  if (locked === undefined) return s.model;
  const hit = views.get(s.model);
  if (hit !== undefined && hit.locked === locked) return hit.view;
  const view = { ...s.model, subs: s.model.subs.map((x) => (isLocked(s, x.owner) ? { ...x, anchors: [] } : x)) };
  views.set(s.model, { locked, view });
  return view;
}
