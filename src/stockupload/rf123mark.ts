// rf123mark.ts — how far the last ✔ 123RF submit got (2026-12-26): the upload it knew last and
// what it left. The icons uploaded since then are what the next one has to find in tab Draft;
// when they are all there, it leaves 123RF's FTP folder out.

import { rf123MarkOf, type Rf123Mark } from "../lib/stockupload/rf123submit";
import { readKey, writeKey } from "../state/safestorage";

export const RF123_MARK_KEY = "iconSplitter.stockUpload.rf123Mark.v1";

/** null = no submit yet, or a damaged note: then nobody can tell, and the FTP folder is looked into. */
export function loadRf123Mark(): Rf123Mark | null {
  try {
    return rf123MarkOf(JSON.parse(readKey(RF123_MARK_KEY) ?? "null"));
  } catch {
    return null;
  }
}

/** A run that knew no upload (its history was empty) never takes the note back to an older one. */
export function saveRf123Mark(mark: Rf123Mark): void {
  const at = Math.max(mark.at, loadRf123Mark()?.at ?? 0);
  writeKey(RF123_MARK_KEY, JSON.stringify({ v: 1, ...mark, at }));
}
