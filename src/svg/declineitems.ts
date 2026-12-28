// declineitems.ts — "Remove" from a list further down the chain (2026-11-06).
// SVG to upload lists items approved in Generate SVG; Upload lists the exports
// of those items. Taking a row out of either list IS declining its item in
// Generate SVG — the same decision a ✕ there writes, through the same path
// (reviewundo.applySvgReviewPatch) and the same "svgReview" history entry, so
// Undo approves it again and every list follows the announcement. Each record
// names where its pair file is (`at`), so the write never depends on Generate
// SVG having listed the item. An item whose file is not in the folder leaves the
// list all the same (2026-12-26, docs/current/sor/remove-without-file.md); one
// whose file could not be written stays, with the reason. On 🗄 Database no file
// is asked for: the item is taken out of the database (2026-12-28, library/decide.ts).

import { withActivity } from "../lib/activity";
import { log } from "../log/logstore";
import { getAppState } from "../state/appstore";
import type { HistoryActions } from "../state/HistoryProvider";
import { libraryMode } from "../state/librarymode";
import { openTabRoot, workingRoot } from "../state/tabroot";
import { announceSvgReviews, applySvgReviewPatch, type ReviewResult, type ReviewResults, type SvgReviewRec } from "./reviewundo";

/** One item to decline: its pair id and its pair file inside the tab's folder ("" = none is known). */
export interface DeclineTarget {
  id: string;
  metaPath: string;
  /** The id its finished files have in the database, when it is another one. */
  packageId?: string;
}

/** Which list asks: its remembered folder, its name in messages, its activity bar. */
export interface DeclineSpec {
  handleKey: string;
  from: string;
  activity: string;
  /** What else the item leaves, said after "declined in Generate SVG". */
  alsoGone: string;
  /** Generate SVG's own list on 🗄 Database (reviewundo `offList`). */
  offList?: boolean;
}

export interface DeclineCtx {
  say: (msg: string, err?: boolean) => void;
  hist: Pick<HistoryActions, "push">;
}

export const plural = (n: number): string => `${n} item${n === 1 ? "" : "s"}`;

function recsOf(targets: readonly DeclineTarget[], spec: DeclineSpec): SvgReviewRec[] {
  const how = { review: "declined" as const, ...(spec.offList === true ? { offList: true } : {}) };
  const noFolder = libraryMode() === "database";
  return targets.flatMap((t) => [
    { id: t.id, ...how, ...(noFolder || t.metaPath === "" ? {} : { at: { handleKey: spec.handleKey, metaPath: t.metaPath } }) },
    ...(t.packageId === undefined ? [] : [{ id: t.packageId, ...how }]),
  ]);
}

/** The click may ask the browser for the list's folder; false = refused, and that was said. */
async function mayWrite(key: string, say: DeclineCtx["say"]): Promise<boolean> {
  const root = await workingRoot(key);
  return root === null || openTabRoot(root, say);
}

/** Writes the decisions; which ones, and why the others not, is in `results`. Answers the database's own reason. */
async function decline(recs: readonly SvgReviewRec[], results: ReviewResults): Promise<string | null> {
  return applySvgReviewPatch({ recs: [...recs] }, results).then(() => null, (error: unknown) => (libraryMode() === "database" && error instanceof Error ? error.message : null));
}

const WHY: Partial<Record<ReviewResult, string>> = {
  busy: "Generate SVG is working on it — wait for it to finish",
  locked: "the browser may not open the folder — click 🔓 Restore access, then remove again",
  failed: "its file could not be written (is it open in another program?)",
  nowhere: "no folder is open for this list — open it, then remove again",
};
const reasonOf = (results: Iterable<ReviewResult | undefined>): string => [...new Set([...results].map((r) => WHY[r ?? "failed"] ?? WHY.failed))].join("; ");

/** `out`: declined now (`noFile`: only the list and the database). `stay`: nothing changed for them. */
interface Sorted { out: SvgReviewRec[]; stay: SvgReviewRec[] }

/** An item of a folder nobody knows stays. */
function sorted(recs: readonly SvgReviewRec[], results: ReviewResults): Sorted {
  const got: Sorted = { out: [], stay: [] };
  for (const rec of recs) {
    const result = results.get(rec.id);
    if (result === "written" || result === "same") got.out.push(rec);
    else if (result === "gone") got.out.push({ ...rec, noFile: true });
    else got.stay.push(rec);
  }
  return got;
}

function removedText(n: { items: number; away: number; stay: number }, spec: DeclineSpec, why: string): string {
  const what = libraryMode() === "database" ? "taken out of the database" : n.away === n.items ? "no file was found in the folder, so only the list changed"
    : `declined in Generate SVG${spec.alsoGone}${n.away === 0 ? "" : `; for ${n.away} no file was found in the folder, so only the list changed`}`;
  const kept = n.stay === 0 ? "" : ` — ${n.stay} ${n.stay === 1 ? "was" : "were"} not removed: ${why}`;
  return `Removed ${plural(n.items)} — ${what} (Undo brings ${n.items === 1 ? "it" : "them"} back)${kept}`;
}

/** Declines every target in Generate SVG as ONE undoable step; false = nothing was removed. */
export async function declineItems(c: DeclineCtx, targets: readonly DeclineTarget[], spec: DeclineSpec): Promise<boolean> {
  if (!(await mayWrite(spec.handleKey, c.say))) return false;
  const results: ReviewResults = new Map();
  const recs = recsOf(targets, spec), doing = libraryMode() === "database" ? "taking them out of the database…" : "marking declined in Generate SVG…";
  const refused = await withActivity(spec.activity, `Removing ${plural(targets.length)} — ${doing}`, () => decline(recs, results));
  const { out, stay } = sorted(recs, results), own = new Set(targets.map((t) => t.id));
  const items = out.filter((r) => own.has(r.id)), left = stay.filter((r) => own.has(r.id)), why = refused ?? reasonOf(left.map((r) => results.get(r.id)));
  if (left.length > 0) log({ level: "warn", feature: "svg", action: "remove-left-out", detail: `${plural(left.length)} not removed from ${spec.from} — ${why}` });
  if (items.length === 0) { c.say(`Nothing was removed — ${why}`, true); return false; }
  announceSvgReviews(out.filter((r) => r.noFile === true)); // the others were told of as they were written
  c.hist.push({
    type: "svgReview", label: `Remove ${plural(items.length)} from ${spec.from}`, origin: getAppState().tab,
    ids: items.map((r) => r.id),
    // every row of these lists is approved by construction (I-78 / I-80)
    before: { recs: out.map((r) => ({ ...r, review: "approved" as const })) }, after: { recs: out },
  });
  c.say(removedText({ items: items.length, away: items.filter((r) => r.noFile === true).length, stay: left.length }, spec, why), left.length > 0);
  return true;
}
