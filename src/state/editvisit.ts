// state/editvisit.ts — ✎ Edit in a list opens the item where it is made, and ← brings the user back (2026-12-28,
// docs/current/sor/edit-from-lists.md). A visit is only the way there and back: every list keeps its own checks, filters,
// order and place. It ends with the arrow, or with any other change of the tab. Not kept over a reload.
import { useSyncExternalStore } from "react";
import type { TabId } from "../lib/session";
import { log } from "../log/logstore";
import { getAppState, setAppState, subscribe } from "./appstore";

export type EditTab = Extract<TabId, "generateSvg" | "svgBuilder">;
/** `by-hand`: open, and the SVG builder's Automatic save is off. `closed`: Generate SVG has no folder it may read.
 *  `missing`: the tab has loaded its list and the item is not in it. */
export type VisitState = "opening" | "open" | "by-hand" | "closed" | "missing";
/** `ids`: an icon can have two, the one its folder gives it now and the one its finished files were saved under. */
export interface EditVisit { from: TabId; to: EditTab; ids: readonly string[]; name: string; state: VisitState }

let visit: EditVisit | null = null;
const listeners = new Set<() => void>();
function put(next: EditVisit | null): void {
  if (next === visit) return;
  visit = next;
  for (const fn of [...listeners]) fn();
}
subscribe(() => { if (visit !== null && getAppState().tab !== visit.to) put(null); });

export function startEdit(what: Pick<EditVisit, "to" | "ids" | "name">): void {
  const from = getAppState().tab;
  if (from === what.to) return;
  log({ feature: "app", action: "edit-from-list", detail: `${from} → ${what.to}`, data: { from, to: what.to } });
  setAppState({ tab: what.to });
  put({ ...what, from, state: "opening" });
}

/** ← : the tab the user came from. */
export function goBack(): void {
  if (visit !== null) setAppState({ tab: visit.from });
}

/** The tab stays, as if it had been opened by hand. */
export const stayHere = (): void => put(null);

/** Said by the tab that was opened. */
export function visitIs(state: VisitState): void {
  if (visit !== null && visit.state !== state) put({ ...visit, state });
}

const listen = (fn: () => void): (() => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const useEditVisit = (): EditVisit | null => useSyncExternalStore(listen, () => visit, () => visit);

/** The ids this tab was opened for, else null. The same array for the whole visit. */
export function useVisitTo(tab: EditTab): readonly string[] | null {
  const now = useEditVisit();
  return now?.to === tab ? now.ids : null;
}
