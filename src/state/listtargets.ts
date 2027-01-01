// listtargets.ts — live source IDs used to validate cross-tab selection undo.

import { pruneRowSelection, sameRowSelection, type RowSelection } from "../lib/reviewselect";

export type CheckableList = "generateSvg" | "upload" | "svgBuilder" | "stockUpload";

const targets: Record<CheckableList, ReadonlySet<string> | null> = {
  generateSvg: null,
  upload: null,
  svgBuilder: null,
  stockUpload: null,
};

/** A completed scan, including an empty one, replaces the known source set. */
export function rememberListTargets(tab: CheckableList, ids: readonly string[]): void {
  targets[tab] = new Set(ids);
}

/** True once a scan has reported this list's sources (the first scan after start has not). */
export function listTargetsKnown(tab: CheckableList): boolean {
  return targets[tab] !== null;
}

/** Before a scan there is no authority; afterwards a sheet's stale placements are refused. */
export function selectionTargetsKnown(tab: CheckableList, selection: RowSelection): boolean {
  return sameRowSelection(selection, stillListed(tab, selection));
}

/** What is left of a selection: a row that is gone never comes back by undo — but it does not stop the undo either (2027-01-01). */
export function stillListed(tab: CheckableList, selection: RowSelection): RowSelection {
  const known = targets[tab];
  return known === null ? selection : pruneRowSelection(selection, known);
}

/** A fresh app session must not inherit a previous root's source set. */
export function resetListTargets(): void {
  targets.generateSvg = null;
  targets.upload = null;
  targets.svgBuilder = null;
  targets.stockUpload = null;
}
