// scan.ts — root handle persistence & strict export/+export.json scan (RULE 4/10).

import type { DirHandleLike } from "../lib/fs";
import { inFolder } from "../state/folderscan";
import { ROOT_KEYS } from "../state/tabroot";
import { fnv1a32 } from "../lib/pairing";
import { beginScan, isCurrent, type ScanSeq } from "../lib/scanseq";
import { discoverExportedItems, type StockDiscovery } from "../lib/stockupload/discovery";
import { sourcePairsOf } from "./sourcepairs";
import { isPackageRoot } from "../library/packageroot";
import { startCompletionSound } from "../ui/completionSound";
import { scanWords } from "../ui/databasewords";
import { saveScanSnapshot } from "./scansnapshot";

export const STOCK_UPLOAD_HANDLE_KEY = ROOT_KEYS.stock;

export interface StockScanRefs {
  seq: ScanSeq;
  scanKey: { current: string | null };
}

export interface StockScanSetters {
  setRootName: (name: string) => void;
  setDiscovery: (d: StockDiscovery) => void;
  setBusy: (b: string | null) => void;
  say: (msg: string, err?: boolean) => void;
}

export function scanFingerprint(rootName: string, found: StockDiscovery): string {
  const payload = {
    root: rootName,
    items: found.items.map((it) => [it.id, it.recordPath, it.record.timestamps.committedAt, it.files]),
    audit: found.audit,
  };
  return fnv1a32(JSON.stringify(payload)).toString(16);
}

/** On 🗄 Database there are only its packages: no export folder, no file beside them. */
export function stockAuditLine(found: StockDiscovery, database = false): string {
  if (database) return `${found.items.length} finished package(s) from the database`;
  return `${found.items.length} exported package(s) · ${found.audit.exportFolders} export folder(s) · ${found.audit.unrecordedFiles} unrecorded file(s) ignored`;
}

function scanWarnings(found: StockDiscovery, database: boolean): string[] {
  const warns: string[] = [], records = database ? "package record(s)" : "export.json file(s)";
  if (found.corruptRecords.length > 0) warns.push(`${found.corruptRecords.length} ${records} are corrupt and skipped`);
  if (found.unreadable.length > 0) warns.push(`${found.unreadable.length} ${records} could not be read`);
  if (found.audit.missingRecordedFiles > 0) warns.push(`${found.audit.missingRecordedFiles} recorded output file(s) are missing from ${database ? "the database" : "export/"}`);
  return warns;
}

export async function scanStockUpload(
  refs: StockScanRefs,
  root: DirHandleLike,
  setters: StockScanSetters,
  audible = false,
): Promise<void> {
  const finish = audible ? startCompletionSound() : () => undefined;
  const ticket = beginScan(refs.seq);
  refs.seq = ticket.seq;
  const words = scanWords(isPackageRoot(root), "Scanning export/ folders…");
  setters.setBusy(words.busy);
  try {
    const found = await inFolder(root, (from) => discoverExportedItems(from, { sourcePairs: sourcePairsOf }));
    if (!isCurrent(refs.seq, ticket.id)) return;
    const key = scanFingerprint(root.name, found);
    if (key === refs.scanKey.current) return;
    refs.scanKey.current = key;
    setters.setRootName(root.name);
    setters.setDiscovery(found);
    void saveScanSnapshot(root, found); // shown at the next start before the folder is read (scansnapshot.ts)
    for (const w of scanWarnings(found, isPackageRoot(root))) setters.say(w, true);
  } catch {
    if (isCurrent(refs.seq, ticket.id)) setters.say(words.failed, true);
  } finally {
    if (isCurrent(refs.seq, ticket.id)) setters.setBusy(null);
    finish(!isCurrent(refs.seq, ticket.id));
  }
}
