// useShownChecks.ts — the selection of a list tab is its checked rows that are
// SHOWN (2026-12-08, user: "the filter narrows the list to 200 items but the
// selection is still 1000, and I must deselect first"). The tab hook hands this
// list — not the stored checks — to every count, button and bulk action, so a
// row a filter hides is never renamed, uploaded, removed or badged. The stored
// checks stay as they are (lib/reviewselect.shownChecks has the rule).
import { useMemo } from "react";
import { shownChecks } from "../lib/reviewselect";

/** One list per change of the checks or of the shown rows. `idOf` must be a stable function. */
export function useShownChecks<T>(checked: readonly string[], visible: readonly T[], idOf: (row: T) => string): string[] {
  return useMemo(() => shownChecks(checked, visible.map(idOf)), [checked, visible, idOf]);
}
