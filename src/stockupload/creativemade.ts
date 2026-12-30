// creativemade.ts — products that are on Creative Market get their stock's status and badge at
// once, when the run ends. The upload writes the same again with its files; after a page reload
// in the middle of a run this is the only place that knows.

import { CREATIVE_ID, CREATIVE_PRESET, isMade, type CreativeMade } from "../lib/stockupload/creativemarket";
import { assignNamedBadge, ensureHardcodedBadges } from "../lib/upload/rowbadge";
import { getRowBadgeState, setRowBadgeState } from "../upload/rowbadgestore";
import { settleCreative } from "./creativeopen";
import { recordSiteUploadStatus } from "./historystore";

export function saveCreativeMade(products: readonly CreativeMade[]): void {
  settleCreative(products);
  const made = products.filter(isMade);
  if (made.length === 0) return;
  for (const { id } of made) recordSiteUploadStatus(id, CREATIVE_ID, { status: "uploaded", formats: [], uploadedAt: new Date().toISOString(), error: null });
  setRowBadgeState(made.reduce((state, { id }) => assignNamedBadge(state, id, CREATIVE_PRESET.name, CREATIVE_ID), ensureHardcodedBadges(getRowBadgeState())));
}
