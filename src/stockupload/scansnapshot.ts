// scansnapshot.ts — the Upload tab's last scan, kept for the next start
// (2026-12-16, user: "load of 1280 is about 15 s — make it close to 1-2 sec").
// In the browser every folder / file call costs about a millisecond, and a scan
// of 1 280 packages needs thousands of them: a reload cannot be quick by
// scanning. So each finished scan is stored (by the helper, state/previewcache.ts; else
// IndexedDB; per folder) and, at the
// next start, shown the moment the remembered folder is known — before the
// folder is read at all. The real scan still runs and has the last word.
//   * kept per folder: its name and the names of its combined member folders;
//   * validated on read (RULE 13): every record is parsed again, and one bad
//     item drops the whole snapshot — the scan then simply fills the list;
//   * never trusted for more than showing: nothing is written from it.
import { idbGet, idbPut, SCANS_STORE } from "../batch/store";
import { currentDatabase } from "../state/dbstate";
import { cachedOne, putCached } from "../state/previewcache";
import { orNull } from "../lib/bounded";
import { membersOf } from "../lib/combinedroot";
import type { DirHandleLike } from "../lib/fs";
import { isPackageRoot } from "../library/packageroot";
import { isRecord } from "../lib/isrecord";
import type { StockDiscovery } from "../lib/stockupload/discovery";
import type { ExportedItem } from "../lib/stockupload/types";
import { parseExportRecord } from "../lib/upload/export";

export const SCAN_SNAPSHOT_STORE = SCANS_STORE;
/** How long the store is waited for at start: a slow store must not hold the tab. */
const LOAD_MS = 1500;

interface Stored { v: 1; root: string; savedAt: string; discovery: StockDiscovery }

/** One key per folder: its name and, for combined folders, each member's name in order. */
export function snapshotKeyOf(root: DirHandleLike): string {
  return `stock\n${root.name}\n${membersOf(root).map((m) => m.name).join("\n")}`;
}

/** Not of the database's own packages (2026-12-27): it gives them itself at the next start, and writing them held the page for a second. */
export async function saveScanSnapshot(root: DirHandleLike, discovery: StockDiscovery): Promise<boolean> {
  if (isPackageRoot(root)) return false;
  const value: Stored = { v: 1, root: root.name, savedAt: new Date().toISOString(), discovery };
  if (currentDatabase() !== null) return putCached(SCAN_SNAPSHOT_STORE, snapshotKeyOf(root), value);
  try { return await idbPut(SCAN_SNAPSHOT_STORE, snapshotKeyOf(root), value); } catch { return false; }
}

const strings = (raw: unknown): raw is string[] => Array.isArray(raw) && raw.every((x) => typeof x === "string");

/** An item as the scan made it — its record parsed again; null when anything is off. */
function itemOf(raw: unknown): ExportedItem | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || typeof raw.stem !== "string" || typeof raw.exportDir !== "string") return null;
  if (typeof raw.recordPath !== "string" || !isRecord(raw.files) || !strings(raw.missingRecorded)) return null;
  try {
    const record = parseExportRecord(raw.record);
    return record === null ? null : { ...(raw as unknown as ExportedItem), record };
  } catch {
    return null;
  }
}

function discoveryOf(raw: unknown): StockDiscovery | null {
  if (!isRecord(raw) || !Array.isArray(raw.items) || !strings(raw.corruptRecords) || !strings(raw.unreadable) || !isRecord(raw.audit)) return null;
  const items = raw.items.map(itemOf);
  if (items.some((it) => it === null)) return null;
  return { items: items as ExportedItem[], corruptRecords: raw.corruptRecords, unreadable: raw.unreadable, audit: raw.audit as unknown as StockDiscovery["audit"] };
}

/** The kept scan of this folder, or null — none, another folder's, damaged, or a store that does not answer. */
export async function loadScanSnapshot(root: DirHandleLike): Promise<StockDiscovery | null> {
  const key = snapshotKeyOf(root);
  const stored = await orNull(currentDatabase() === null ? idbGet<unknown>(SCAN_SNAPSHOT_STORE, key) : cachedOne(SCAN_SNAPSHOT_STORE, key), LOAD_MS);
  if (!isRecord(stored) || stored.v !== 1 || stored.root !== root.name) return null;
  return discoveryOf(stored.discovery);
}
