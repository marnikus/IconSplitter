// isolate.ts — isolate mode of edit mode (2026-11-29). The key 0 isolates the
// selected objects: every OTHER object of that moment is locked — still drawn
// (dimmed) and still snapped to, but no click, box, Ctrl+A or list row picks
// it. 0 again leaves the mode. The session keeps the locked objects, not the
// isolated ones, so an object made inside the mode (split off, pasted, filled)
// is free. Picking looks at `pickModel`: the model with the locked objects'
// lines taken out (their places in the model stay, so anchor picks stay valid).
// Crossings are only between the isolated objects (2026-11-30, user): line
// cuts, fill cuts and the Fill tool work on `pickModel` (`onFreeLines`), so a
// locked object neither bounds a cut nor closes an area. Snapping still sees it.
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

/**
 * An edit worked out on the free objects' lines only (isolate mode; the plain model otherwise), with the
 * locked objects' own subpaths put back in their places. Null when the edit made nothing — or when the locked
 * subpaths no longer line up, so a locked object is never written without its geometry.
 */
export function onFreeLines(s: Pick<EditSession, "model" | "locked">, edit: (m: PathModel) => PathModel | null): PathModel | null {
  const out = edit(pickModel(s));
  return out === null || s.locked === undefined ? out : withLockedBack(s.model, out, s);
}

function withLockedBack(real: PathModel, out: PathModel, s: Pick<EditSession, "locked">): PathModel | null {
  const queue = new Map<number, PathModel["subs"]>();
  for (const sub of real.subs) if (isLocked(s, sub.owner)) queue.set(sub.owner as number, [...(queue.get(sub.owner as number) ?? []), sub]);
  const subs = out.subs.map((sub) => (isLocked(s, sub.owner) ? queue.get(sub.owner as number)?.shift() : sub));
  if (subs.some((x) => x === undefined) || [...queue.values()].some((q) => q.length > 0)) return null;
  return { ...out, subs: subs as PathModel["subs"] };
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
