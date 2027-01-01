// useEditShapes.ts — the shape operations of edit mode on the selected shapes
// (2026-11-27): Expand stroke (lib/pathedit/outline) and Divide
// (lib/pathedit/divide), Group and Ungroup (lib/pathedit/groups, ungroup), Split and
// Combine (lib/pathedit/split, 2026-11-29). Each is one undo step of the
// session, and each says what it did — or why it did nothing. Colours are
// taken as the browser really draws them (a stylesheet can overrule the
// file's attributes), falling back to the file's own.

import { useCallback, useState, type RefObject } from "react";
import { divideObjects } from "../../lib/pathedit/divide";
import type { EditorState } from "../../lib/pathedit/gesture";
import { groupSession } from "../../lib/pathedit/groups";
import { shapeLooks, type ShapeLook } from "../../lib/pathedit/looks";
import type { PathModel } from "../../lib/pathedit/model";
import { expandStrokes } from "../../lib/pathedit/outline";
import { cssToHex } from "../../lib/pathedit/palette";
import { commit, type EditSession } from "../../lib/pathedit/session";
import { combineSession, splitSession } from "../../lib/pathedit/split";
import { toggleTransform, transformPivot } from "../../lib/pathedit/transform";
import { ungroupSession, whyNotUngrouped } from "../../lib/pathedit/ungroup";

/** The file's looks, with each drawn shape's colours as the browser shows them. */
export function drawnLooks(source: string, root: ShadowRoot | null): ShapeLook[] {
  return shapeLooks(source).map((look, o) => {
    const el = root?.querySelector(`[data-edit-path="${o}"]`) ?? null;
    if (el === null) return look;
    const css = getComputedStyle(el);
    return { ...look, fill: cssToHex(css.fill) ?? look.fill, stroke: look.stroke === null ? null : cssToHex(css.stroke) ?? look.stroke };
  });
}

export interface EditShapes {
  /** The selected shapes' lines become filled outlines. */
  expand: () => void;
  /** The selected overlapping fills are cut into separate pieces. */
  divide: () => void;
  /** The selected shapes become one group / their groups are dissolved. */
  group: () => void;
  ungroup: () => void;
  /** The picked lines / pieces become objects of their own; everything picked becomes one object. */
  split: () => void;
  combine: () => void;
  /** Transform mode on / off (Ctrl+T, E, ⤧; 2026-12-04). */
  transform: () => void;
  /** What the last of these did, or why it did nothing ("" before the first). */
  note: string;
}

/** What each operation says: when it changed the drawing, and when there was nothing for it to do. */
const SAID = {
  group: ["Grouped", "Nothing to group — pick two or more shapes or lines"],
  ungroup: ["Ungrouped", "Nothing to ungroup — nothing picked is in a group"],
  split: ["Split into separate objects", "Nothing to split — pick a line or piece of a bigger object"],
  combine: ["Combined into one object", "Nothing to combine — pick two or more objects"],
  transform: ["Transform: drag ⊕ to move the anchor point · rotation turns around it · Shift + a handle scales evenly around it · Esc ends",
    "Nothing to transform — pick a shape or a group first"],
} as const;

type Make = (m: PathModel, owners: readonly number[], looks: ShapeLook[]) => PathModel | null;

/** The session after an operation: one undo step, the new shapes selected with the old, no anchors picked. */
function applied(st: EditorState, next: PathModel): EditorState {
  const before = new Set((st.session.model.adds ?? []).map((a) => a.owner));
  const fresh = (next.adds ?? []).map((a) => a.owner).filter((o) => !before.has(o));
  const session = commit(st.session, next);
  return { ...st, session: { ...session, objects: [...session.objects, ...fresh], selection: [], active: null } };
}

export function useEditShapes(source: string, host: RefObject<HTMLElement | null>, st: EditorState | null, setSt: (st: EditorState) => void): EditShapes {
  const run = useCallback((make: Make) => {
    if (st === null || st.session.objects.length === 0) return;
    const next = make(st.session.model, st.session.objects, drawnLooks(source, host.current?.shadowRoot ?? null));
    if (next !== null) setSt(applied(st, next));
  }, [st, setSt, source, host]);
  const expand = useCallback(() => run(expandStrokes), [run]);
  const divide = useCallback(() => run((m, owners, looks) => divideObjects(m, owners, looks, looks.length)), [run]);
  const [note, setNote] = useState("");
  const change = useCallback((make: (s: EditSession) => EditSession, said: readonly [string, string]) => {
    if (st === null) return;
    const session = make(st.session);
    setNote(session === st.session ? said[1] : said[0]);
    if (session !== st.session) setSt({ ...st, session });
  }, [st, setSt]);
  const group = useCallback(() => change(groupSession, SAID.group), [change]);
  const ungroup = useCallback(() => {
    const held = st === null ? null : whyNotUngrouped(st.session, source);
    change((s) => ungroupSession(s, source), held === null ? SAID.ungroup : [`Ungrouped — but ${held}`, held]);
  }, [st, change, source]);
  const split = useCallback(() => change(splitSession, SAID.split), [change]);
  const combine = useCallback(() => change(combineSession, SAID.combine), [change]);
  const transform = useCallback(() => {
    const ending = st !== null && transformPivot(st.session) !== null;
    change(toggleTransform, ending ? ["Transform ended", ""] : SAID.transform);
  }, [st, change]);
  return { expand, divide, group, ungroup, split, combine, transform, note };
}
