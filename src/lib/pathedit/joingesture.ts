// joingesture.ts — Ctrl+Shift + drag joins areas (2026-11-30, join.ts): a press
// of the Select tool with Ctrl+Shift on a painted closed area (not on a line or
// a point — there Ctrl keeps its meaning) starts collecting the areas the
// pointer passes; they are outlined while the drag lasts, and the release
// joins them into the object painted on top at the start — one undo step,
// nothing recorded when nothing changes. Isolate mode: only the isolated
// objects bound areas or give them up (isolate.ts `onFreeLines`). Pure.

import { flattenCycle } from "./boolean";
import type { EditorState, PointerInput } from "./gesture";
import type { Hit } from "./hit";
import { onFreeLines, pickModel } from "./isolate";
import { joinCells } from "./join";
import type { Pt } from "./model";
import { cellAt } from "./planarface";
import { paintedSubAt } from "./region";
import { commit, type EditSession } from "./session";

export interface JoinDrag { kind: "join"; points: Pt[] }

/** The outline of the area under `p` (as the free lines make it), or null. */
function areaAt(s: EditSession, p: Pt): Pt[] | null {
  const cell = cellAt(pickModel(s), p);
  return cell === null ? null : flattenCycle(cell.segs);
}

/** Ctrl+Shift on a painted area arms the join; null = the press works as before. */
export function joinDown(st: EditorState, input: PointerInput, hit: Hit): EditorState | null {
  const s = st.session;
  if (s.tool !== "select" || !input.ctrl || !input.shift || input.alt || hit.kind !== "none") return null;
  const area = paintedSubAt(pickModel(s), input.p) === null ? null : areaAt(s, input.p);
  if (area === null) return null;
  return { ...st, drag: { kind: "join", points: [input.p] }, joinHint: [area] };
}

const same = (a: Pt[], b: Pt[]): boolean => a.length === b.length && a.every((p, k) => p.x === b[k].x && p.y === b[k].y);

/** Each new area the pointer reaches is collected and outlined. */
export function joinMove(st: EditorState, d: JoinDrag, p: Pt): EditorState {
  const area = areaAt(st.session, p);
  if (area === null || (st.joinHint ?? []).some((h) => same(h, area))) return st;
  return { ...st, drag: { ...d, points: [...d.points, p] }, joinHint: [...(st.joinHint ?? []), area] };
}

/** Release: the collected areas joined, one undo step (the point selection goes: the outlines were rebuilt). */
export function joinUp(st: EditorState, d: JoinDrag): EditorState {
  const s = st.session;
  const cleared = { ...st, drag: null, joinHint: null };
  const model = onFreeLines(s, (m) => joinCells(m, d.points));
  if (model === null) return cleared;
  const owners = new Set(model.subs.map((x) => x.owner));
  return { ...cleared, session: { ...commit(s, model), selection: [], active: null, objects: s.objects.filter((o) => owners.has(o)) } };
}
