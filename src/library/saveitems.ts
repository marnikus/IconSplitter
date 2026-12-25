// saveitems.ts — 🗄 Save to DB: finished files (SVG + EPS, never a picture) of many items go to the library database
// without an export (2026-12-25, docs/current/sor/library-save-to-db.md). SVG to upload (upload/dbsave.ts) and the SVG
// builder (svgBuilder/actions/sheetdbsave.ts) make their packages; this runs a few at once, says on each row what
// happens to it, and never lets one item's failure touch another's.
import { putPackages } from "../lib/library/client";
import { log } from "../log/logstore";
import { loadBridgeConfig } from "../upload/configstore";
import type { PackageSave } from "./packageroot";
import { packagesSaved, setSaveWork } from "./packagenotes";

export const NO_DATABASE = "The library database does not answer — start the helper (run_ftp_bridge.bat), then try again";

export interface SaveItems {
  ids: readonly string[];
  /** How many at once. */
  lanes: number;
  signal: AbortSignal;
  /** The finished package; throws with the reason when it cannot be made whole. */
  make: (id: string) => Promise<PackageSave>;
  /** After every item: null = saved, else why not. */
  step: (id: string, reason: string | null) => void;
}
export interface SaveOutcome { saved: string[]; failed: number }

type Saved = "saved" | "stopped" | { reason: string };

async function saveOne(run: SaveItems, id: string): Promise<Saved> {
  try {
    const pkg = await run.make(id);
    if (run.signal.aborted) return "stopped";
    const sent = await putPackages([pkg], [], loadBridgeConfig().url);
    return sent.ok ? "saved" : { reason: sent.reason };
  } catch (error) {
    if (run.signal.aborted) return "stopped";
    return { reason: error instanceof Error ? error.message : "its files could not be made" };
  }
}

function failed(id: string, reason: string): void {
  setSaveWork(id, { busy: false, failed: reason });
  log({ level: "error", feature: "library", action: "save-to-db-failed", ids: { item: id }, detail: `The database did not get this item — ${reason}` });
}

/** One lane takes the next item until none is left or the run is cancelled; a cancelled item is as it was before. */
async function lane(run: SaveItems, queue: { next: number }, out: SaveOutcome): Promise<void> {
  while (!run.signal.aborted && queue.next < run.ids.length) {
    const id = run.ids[queue.next++];
    setSaveWork(id, { busy: true, failed: null });
    const how = await saveOne(run, id);
    if (how === "stopped") return setSaveWork(id, null);
    if (how === "saved") { out.saved.push(id); packagesSaved([id]); } else { out.failed += 1; failed(id, how.reason); }
    run.step(id, how === "saved" ? null : how.reason);
  }
}

export async function saveItems(run: SaveItems): Promise<SaveOutcome> {
  const out: SaveOutcome = { saved: [], failed: 0 }, queue = { next: 0 };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(run.lanes, run.ids.length)) }, () => lane(run, queue, out)));
  return out;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** The one line a save ends with — on the screen and in the log. */
export function saveLine(b: { what: string; saved: number; failed: number; already: number; stopped: boolean; notes?: readonly string[] }): string {
  if (b.saved + b.failed === 0 && !b.stopped) return b.already === 1 ? `This ${b.what} is already in the database as it is now` : `All ${count(b.already, b.what)} are already in the database as they are now`;
  return [
    `${b.stopped ? "Stopped — saved" : "Saved"} ${count(b.saved, b.what)} to the database (SVG + EPS)`,
    ...(b.already > 0 ? [`${b.already} already there`] : []),
    ...(b.failed > 0 ? [`${b.failed} not saved, the reason is on the row`] : []),
    ...(b.notes ?? []),
  ].join(" · ");
}

export function logSaved(line: string, bad: boolean): void {
  log({ level: bad ? "warn" : "info", feature: "library", action: "save-to-db", detail: line });
}
