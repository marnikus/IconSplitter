// declineasset.ts — 🗑 on an artboard icon (2026-11-13): take the icon out of
// "approved" for good when it passed validation but is not a good product after
// all. It is the same decision as "Remove" in SVG to upload / Upload: the item is
// declined in Generate SVG (svg/declineitems) with one "svgReview" history entry,
// so Undo approves it again and Redo declines it again. Nothing here edits the
// builder for the click: the builder follows every decision written to files
// (`useBuilderReviewFollower`), so a click, an undo and a redo all update it the
// same way — a declined icon leaves the library, the sheet and the locks (an artboard that
// has it notes it and is not valid until it is fixed, losticons.ts); an
// icon approved again comes back with a rescan.
import { useEffect, useRef } from "react";
import { declineItems } from "../svg/declineitems";
import { onSvgReviewsWritten, type SvgReviewRec } from "../svg/reviewundo";
import { withEmptyFor } from "../lib/svgBuilder/slots";
import { libraryMode } from "../state/librarymode";
import type { BuilderActionContext } from "./actiontypes";
import type { BuilderApi } from "./useSvgBuilder";
import { builderOpened } from "./keptartboards";
import { BUILDER_HANDLE_KEY } from "./scan";

const SPEC = { handleKey: BUILDER_HANDLE_KEY, from: "the SVG builder", activity: "svgBuilder", alsoGone: " — it leaves the builder library and the sheet" };

export async function declineBuilderAsset(ctx: BuilderActionContext, id: string): Promise<boolean> {
  const asset = ctx.assets.find((a) => a.id === id);
  if (asset === undefined) { ctx.say("That icon is no longer in the library", true); return false; }
  if (ctx.hist === null) { ctx.say("Undo is not available here — nothing was removed", true); return false; }
  return declineItems({ say: ctx.say, hist: ctx.hist }, [{ id, metaPath: asset.metaPath }], SPEC);
}

/** Declined icons leave the library, the sheet and the locks, and their artboards note it — also those whose icons this library does not have; an approved one it lacks needs a rescan. */
export function reactToBuilderReviews(b: BuilderApi, recs: readonly Pick<SvgReviewRec, "id" | "review">[]): { rescan: boolean } {
  const known = new Set(b.assets.map((a) => a.id)), onSheets = new Set(b.artboards.flatMap((a) => a.placedIds));
  const gone = new Set(recs.filter((r) => r.review !== "approved" && (known.has(r.id) || onSheets.has(r.id))).map((r) => r.id));
  if (gone.size > 0) b.actions.dropAssets([...gone]);
  return { rescan: recs.some((r) => r.review === "approved" && !known.has(r.id)) };
}

/**
 * The mounted builder follows every item decision written to files, wherever it came from. Working from the database it
 * is told by that: what left it and which sheets went with it (2026-12-28), and when an approval is in it (useLibrarySource.ts).
 */
export function useBuilderReviewFollower(b: BuilderApi): void {
  const latest = useRef(b);
  latest.current = b;
  useEffect(() => builderOpened(), []);
  useEffect(() => onSvgReviewsWritten((recs) => {
    if (libraryMode() === "database" && latest.current.libraryRepo !== null) return;
    const { rescan } = reactToBuilderReviews(latest.current, recs);
    if (rescan && latest.current.root !== null && libraryMode() !== "database") latest.current.actions.rescan();
  }), []);
}

/** Placements without the dropped icons: each leaves an empty cell, never a shifted sheet. */
export function withoutAssets(placed: readonly string[], drop: ReadonlySet<string>): string[] {
  return withEmptyFor(placed, (id) => drop.has(id));
}
