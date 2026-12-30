// problems.ts — the order "Problems first" of the Upload list (2026-12-29, user: "add the option sort by warning /
// problematic items"): the rows with a warning on top, what keeps an image from every stock before what is only said.
// The same rule is the filter "⚠ Problems only" (2026-12-29, user: "… as checkbox display - problem items only").
import { useMemo, useSyncExternalStore } from "react";
import { showsDeletedIcon } from "../lib/stockupload/deletedgate";
import type { DeclinedItem } from "../lib/stockupload/declined";
import type { SecondTry } from "../lib/stockupload/secondtry";
import { hasUploadMetadata } from "../lib/stockupload/metadatagate";
import { isRenamedForUpload } from "../lib/stockupload/namegate";
import type { ExportedItem, StockPresetState } from "../lib/stockupload/types";
import { losesParts } from "../lib/upload/damagedexports";
import type { RowBadgeState } from "../lib/upload/rowbadge";
import { subscribeStockUploadBatches } from "./batchhistorystore";
import { declinedItems } from "./declinedmarks";
import { openTry, secondTryItems } from "./secondtrymarks";
import { lacksOf, useWantedFiles, type WantedFiles } from "./wantedfiles";

export interface ProblemFacts { wanted: readonly WantedFiles[]; rowBadges: RowBadgeState; /** What a stock refused. */ declined: ReadonlyMap<string, DeclinedItem>; /** What goes there once more. */ again: ReadonlyMap<string, SecondTry[]> }

/** The worst first: the first one that is true of a row is its place. */
const PROBLEMS: ReadonlyArray<(item: ExportedItem, facts: ProblemFacts) => boolean> = [
  (item) => showsDeletedIcon(item) || losesParts(item.record), // a declined icon, an empty cell, lines missing: no stock gets it
  (item, { wanted, rowBadges }) => lacksOf(item, wanted, rowBadges).length > 0,
  (item) => !hasUploadMetadata(item),
  (item) => !isRenamedForUpload(item),
  (item) => item.olderThanDrawing === true,
  (item, { declined }) => declined.has(item.id),
  (item, { again, rowBadges }) => openTry(again.get(item.id), rowBadges) !== null,
];

/** 0 = the worst; a row without a problem has the largest number. */
export function problemRank(item: ExportedItem, facts: ProblemFacts): number {
  const at = PROBLEMS.findIndex((has) => has(item, facts));
  return at === -1 ? PROBLEMS.length : at;
}

/** The rank of a row without a problem. */
export const NO_PROBLEM = PROBLEMS.length;

/** Has the row any problem at all? (⚠ Problems only) */
export const hasProblem = (item: ExportedItem, facts: ProblemFacts): boolean => problemRank(item, facts) < NO_PROBLEM;

/** The ⚠ Problems only test made from a rank (`useProblemRank`); null without one. */
export const problemTest = (rank: ((item: ExportedItem) => number) | null) => (rank === null ? null : (item: ExportedItem) => rank(item) < NO_PROBLEM);

/** `on`: Problems first or ⚠ Problems only. null otherwise: the list is not sorted again for a badge or an answer of a stock. */
export function useProblemRank(on: boolean, presets: StockPresetState, rowBadges: RowBadgeState): ((item: ExportedItem) => number) | null {
  const wanted = useWantedFiles(presets, rowBadges), declined = useSyncExternalStore(subscribeStockUploadBatches, declinedItems);
  const again = useSyncExternalStore(subscribeStockUploadBatches, secondTryItems);
  return useMemo(() => (on ? (item) => problemRank(item, { wanted, rowBadges, declined, again }) : null), [on, wanted, rowBadges, declined, again]);
}
