// removerows.ts — "Remove" in Upload (2026-11-06). Upload lists the exports of
// items approved in Generate SVG, so taking a row out IS declining its source
// item there (svg/declineitems): it leaves SVG to upload as well, and Upload's
// scan hides an export whose source is no longer approved. The list follows
// every announced decision (`reactToStockReviews`) — a click, an undo, a redo.
// In Database mode the items come without their pair files (2026-12-26): the
// path is made from the record, and an item with no file leaves the database.

import { useCallback, useEffect, useMemo, useRef } from "react";
import { markedName } from "../lib/naming";
import { pairId } from "../lib/pairing";
import { metaFileName } from "../lib/pairpath";
import { pairDirOf } from "../lib/stockupload/discovery";
import { takenRows, type TakenRows } from "../lib/takenrows";
import { isSheetItem } from "../lib/stockupload/itemstyle";
import type { ExportedItem } from "../lib/stockupload/types";
import { onPackagesChanged } from "../library/packagenotes";
import { getAppState, patchStockUpload } from "../state/appstore";
import { libraryMode } from "../state/librarymode";
import { declineItems, plural, type DeclineCtx, type DeclineTarget } from "../svg/declineitems";
import { onSvgReviewsWritten, type SvgReviewRec } from "../svg/reviewundo";
import { STOCK_UPLOAD_HANDLE_KEY } from "./scan";

export interface StockRemoveCtx extends DeclineCtx {
  items: ExportedItem[];
  uploading: boolean;
}

const SPEC = {
  handleKey: STOCK_UPLOAD_HANDLE_KEY, from: "Upload", activity: "stock", alsoGone: ", so it also left SVG to upload",
};

/** Why these items cannot be removed now, or null. */
function refusal(c: StockRemoveCtx, items: readonly ExportedItem[]): string | null {
  if (items.length === 0) return "Select the items to remove";
  if (c.uploading) return "An upload is running — wait or cancel it first; nothing was removed";
  const orphans = items.filter((it) => !it.source).length;
  if (orphans === 0 || libraryMode() === "database") return null;
  return `${plural(orphans)} ${orphans === 1 ? "has" : "have"} no pair file under this folder — open the folder that holds the sources, not only export/; nothing was removed`;
}

/** The item's source: its pair file where the scan found it, else where the record says it was. A sheet has none. */
export function targetOf(it: ExportedItem): DeclineTarget {
  if (it.source) return { id: it.source.id, metaPath: it.source.metaPath };
  const dir = pairDirOf(it.exportDir), { base, suffix } = it.record.pair;
  if (dir === null || base === "" || isSheetItem(it)) return { id: it.id, metaPath: "" };
  const id = pairId(dir, base, suffix), name = metaFileName(markedName(base, suffix, ".png"));
  return { id, metaPath: dir === "" ? name : `${dir}/${name}`, ...(id === it.id ? {} : { packageId: it.id }) };
}

/** Declines the items' sources in Generate SVG, which takes them out of this list. */
export async function removeStockItems(c: StockRemoveCtx, ids: readonly string[]): Promise<boolean> {
  const items = c.items.filter((it) => ids.includes(it.id));
  const why = refusal(c, items);
  if (why !== null) { c.say(why, true); return false; }
  return declineItems(c, items.map(targetOf), SPEC);
}

interface FollowParts {
  items: ExportedItem[];
  setItems: (items: ExportedItem[]) => void;
  /** The items that left: one that comes back is shown before the list is read again. */
  taken?: TakenRows<ExportedItem>;
}

/** An icon that is only not approved now ("needs review") keeps its finished files in the database: their row stays and says so (library/filelinks.ts). */
const leaves = (r: Pick<SvgReviewRec, "review">): boolean => r.review === "declined" || (r.review !== "approved" && libraryMode() !== "database");

/** Is it one of these — by its own id or by its source's? */
const among = (ids: ReadonlySet<string>) => (it: ExportedItem): boolean => ids.has(it.id) || (it.source ? ids.has(it.source.id) : false);

/** Items whose source was declined leave the list and the selection; a re-approved one is put back as it left, and needs a rescan. */
export function reactToStockReviews(c: FollowParts, recs: readonly Pick<SvgReviewRec, "id" | "review">[]): { rescan: boolean } {
  dropStockItems(c, new Set(recs.filter(leaves).map((r) => r.id)));
  const listed = (id: string) => c.items.some((it) => it.id === id || it.source?.id === id);
  const back = new Set(recs.filter((r) => r.review === "approved" && !listed(r.id)).map((r) => r.id));
  const shown = back.size === 0 ? c.items : c.taken?.putBack(c.items, among(back)) ?? c.items;
  if (shown !== c.items) c.setItems([...shown]);
  return { rescan: back.size > 0 };
}

/** These leave the list and the selection. */
export function dropStockItems(c: FollowParts, gone: ReadonlySet<string>): void {
  const hit = among(gone);
  const leaving = c.items.filter(hit).map((it) => it.id);
  if (leaving.length > 0) {
    c.taken?.take(c.items, hit);
    c.setItems(c.items.filter((it) => !hit(it)));
    const out = new Set(leaving);
    const { checked, activeId, anchorId } = getAppState().stockUpload;
    patchStockUpload({
      checked: checked.filter((id) => !out.has(id)),
      activeId: activeId !== null && out.has(activeId) ? null : activeId,
      anchorId: anchorId !== null && out.has(anchorId) ? null : anchorId,
    });
  }
}

interface FollowCtx extends FollowParts {
  /** Rescans now if this tab is open and idle; otherwise its next visit rescans anyway. */
  rescanIfOpen: () => void;
}

/** The mounted panel follows every item decision written to files, wherever it came from. */
export function useStockReviewFollower(c: FollowCtx): void {
  const taken = useMemo(() => takenRows<ExportedItem>((it) => it.id), []), latest = useRef(c);
  latest.current = { ...c, taken };
  useEffect(() => onSvgReviewsWritten((recs) => {
    if (reactToStockReviews(latest.current, recs).rescan) latest.current.rescanIfOpen();
  }), []);
  useEffect(() => onPackagesChanged((news) => { // their finished files left the database (2026-12-26)
    if (news.removed.length > 0 && libraryMode() === "database") dropStockItems(latest.current, new Set(news.removed));
  }), []);
}

/** The Remove buttons' handler: one stable callback that reads the latest context. */
export function useStockRemoveAction(c: StockRemoveCtx): (ids: string[]) => void {
  const latest = useRef(c);
  latest.current = c;
  return useCallback((ids: string[]) => { void removeStockItems(latest.current, ids); }, []);
}
