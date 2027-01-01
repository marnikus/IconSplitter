// remove.ts — whole shapes leave the drawing (2027-01-01, user: "can't delete a whole layer by selecting it"): Delete with
// shapes selected and no points picked (keys.ts), and 🗑 of the Layers panel. Finish then writes the file without their
// elements, and without a group that held nothing else (treewrite.ts). Pure.

import { withoutMembers } from "./groups";
import { isLocked } from "./isolate";
import { commit, type EditSession } from "./session";

/** These objects are gone — one undo step; what isolate mode locks stays. The same session when there is nothing to take. */
export function removeObjects(s: EditSession, owners: readonly number[] = s.objects): EditSession {
  const gone = new Set(owners.filter((o) => !isLocked(s, o)));
  const subs = s.model.subs.filter((x) => x.owner === undefined || !gone.has(x.owner));
  if (subs.length === s.model.subs.length) return s;
  return { ...commit(s, { subs, ...withoutMembers(s.model, gone) }), objects: s.objects.filter((o) => !gone.has(o)), selection: [], active: null };
}
