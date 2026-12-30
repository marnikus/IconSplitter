import { startCompletionSound } from "../ui/completionSound";
// scan.ts — scanning the picked root for the "SVG to upload" tab (design §3.2).
// Mirrors svg/scan.ts: one ticket per scan, discovery, ONE complete commit,
// an unchanged snapshot commits nothing, and only the newest scan may commit
// (scanseq). The setters are plain callbacks so the orchestration is testable
// without the store.

import type { DirHandleLike } from "../lib/fs";
import { beginScan, isCurrent, type ScanSeq } from "../lib/scanseq";
import { fnv1a32 } from "../lib/pairing";
import { iconsIn } from "../library/iconroot";
import { isPackageRoot } from "../library/packageroot";
import { scanWords } from "../ui/databasewords";
import { openFolder } from "../state/folderscan";
import { ROOT_KEYS } from "../state/tabroot";
import { discoverUploadSources, type UploadDiscovery, type UploadRowSource } from "./discovery";

/** This tab's remembered root handle (its own slot, like `__svg__`). */
export const UPLOAD_HANDLE_KEY = ROOT_KEYS.upload;

export interface UploadScanSetters {
  setRootName: (name: string) => void;
  setRows: (rows: UploadRowSource[]) => void | Promise<void>;
  setDiscovery: (d: UploadDiscovery | null) => void;
  setBusy: (b: string | null) => void;
  say: (msg: string, err?: boolean) => void;
}

export interface UploadScanRefs {
  /** Mutated in place: the monotonic scan ticket state. */
  seq: ScanSeq;
  /**
   * The FOLDER snapshot key of the last committed scan (unchanged → no
   * commit). It is NOT the API key: `key` means the provider key everywhere in
   * this tab, and calling this one the same thing is how a scan overwrote the
   * saved key with a folder hash — which the provider then answered with
   * `400 API key not valid`. One ref, one meaning (see SvgRefs.scanKey).
   */
  scanKey: { current: string | null };
}

/** Scans the root and commits one complete snapshot (or nothing). */
export async function scanUpload(refs: UploadScanRefs, root: DirHandleLike, setters: UploadScanSetters, audible = false): Promise<void> {
  const finish = audible ? startCompletionSound() : () => undefined;
  const ticket = beginScan(refs.seq);
  refs.seq = ticket.seq;
  const words = scanWords(isPackageRoot(root), "Scanning approved SVGs…");
  setters.setBusy(words.busy);
  const folder = await openFolder(root); // open until the rows are there: they read their records through it too (rowmodel)
  try {
    const found = iconsIn(root) ?? await discoverUploadSources(folder.from);
    if (!isCurrent(refs.seq, ticket.id)) return; // a newer scan took over
    const key = scanKeyOf(root.name, found);
    if (key === refs.scanKey.current) return; // same folder, same snapshot: nothing to do
    setters.setRootName(root.name);
    const assembled = setters.setRows(found.rows);
    setters.setDiscovery(found);
    refs.scanKey.current = key;
    for (const warning of warnings(found)) setters.say(warning, true);
    await assembled;
  } catch {
    if (isCurrent(refs.seq, ticket.id)) setters.say(words.failed, true);
  } finally {
    folder.close();
    if (isCurrent(refs.seq, ticket.id)) setters.setBusy(null);
    finish(!isCurrent(refs.seq, ticket.id));
  }
}

/** The one audit line the source bar shows and the scan logs (RULE 10). */
export function auditLine(found: UploadDiscovery): string {
  if (found.database !== undefined) return `${found.rows.length} icons from the database · the folder is not read`;
  return `${found.rows.length} approved SVG(s) · ${found.audit.svgFiles} SVG file(s) · ${found.excluded.length} pair(s) not listed · ${found.corruptFiles.length} corrupt pair file(s)`;
}

/** The snapshot key: a stable fingerprint of what the scan found. */
function scanKeyOf(rootName: string, found: UploadDiscovery): string {
  const canonical = JSON.stringify({
    root: rootName,
    rows: found.rows.map((r) => [r.id, r.svgPath, r.fingerprint, r.version, r.createdAt ?? null, ...(r.database === true ? [r.groupId ?? 0] : [])]), // createdAt: a version's time moves the Created filter; groupId: a move to another group (🗄 Database)
    excluded: found.excluded.map((e) => [e.id, e.kind]),
    audit: found.audit,
    ...(found.database === undefined ? {} : { database: found.database.stamp }),
  });
  return fnv1a32(canonical).toString(16);
}

function warnings(found: UploadDiscovery): string[] {
  return [
    ...(found.corruptFiles.length > 0 ? [`${found.corruptFiles.length} pair file(s) could not be parsed — their pairs are not listed`] : []),
    ...(found.excluded.length > 0 ? [`${found.excluded.length} pair(s) have no approved SVG version — approve one in Generate SVG first`] : []),
    ...(found.unreadable.length > 0 ? [`${found.unreadable.length} file(s) could not be read and are marked unreadable`] : []),
  ];
}
