// trashpurge.ts — the sheets' trash is kept for 24 hours (2026-12-01, user:
// "removed sheets should not be saved for a long time — 24 hours max, then
// cleaned"). Every `.removed versions` folder under `_artboard_sheets` (the
// removed templates / artboards, and the older copies of sheet files kept beside
// an artboard) loses what was put there more than 24 hours ago. When that was
// is read from the entry's own stamp (`yyyymmdd-hhmmss`, lib/svgBuilder/removal
// `trashStamp`, local time) — an entry without one is never touched. After the
// purge, Undo of that removal brings the lists back without the folders.
import { TRASH_DIR, type DirHandleLike } from "../lib/fs";
import { SHEETS_DIR } from "../lib/svgBuilder/sheetfolders";

export const TRASH_KEEP_MS = 24 * 60 * 60 * 1000;
/** How deep `.removed versions` folders are looked for: date folders, template, artboard. */
const DEPTH = 5;

const STAMP = /(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/;

/** When a trash entry was put there, from the stamp in its name; null when it has none. */
export function trashedAt(name: string): Date | null {
  const m = STAMP.exec(name);
  if (m === null) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  const at = new Date(y, mo - 1, d, h, mi, s);
  return Number.isNaN(at.getTime()) ? null : at;
}

async function listOf(dir: DirHandleLike): Promise<[string, DirHandleLike | { kind: "file" }][]> {
  const out: [string, DirHandleLike | { kind: "file" }][] = [];
  try { for await (const entry of dir.entries()) out.push(entry); } catch { /* unreadable: nothing to clean */ }
  return out;
}

/** One trash folder: its entries older than the limit removed. */
async function purgeOne(trash: DirHandleLike, now: Date): Promise<number> {
  let removed = 0;
  for (const [name] of await listOf(trash)) {
    const at = trashedAt(name);
    if (at === null || now.getTime() - at.getTime() <= TRASH_KEEP_MS) continue;
    try { await trash.removeEntry?.(name, { recursive: true }); removed += 1; } catch { /* in use: the next scan tries again */ }
  }
  return removed;
}

async function purgeUnder(dir: DirHandleLike, now: Date, depth: number): Promise<number> {
  let removed = 0;
  for (const [name, handle] of await listOf(dir)) {
    if (handle.kind !== "directory") continue;
    if (name === TRASH_DIR) removed += await purgeOne(handle as DirHandleLike, now);
    else if (depth > 0) removed += await purgeUnder(handle as DirHandleLike, now, depth - 1);
  }
  return removed;
}

/** Cleans every trash folder under `<root>/_artboard_sheets`; how many entries were deleted. */
export async function purgeSheetTrash(root: DirHandleLike, now: Date = new Date()): Promise<number> {
  const sheets = await root.getDirectoryHandle(SHEETS_DIR).catch(() => null);
  return sheets === null ? 0 : purgeUnder(sheets, now, DEPTH);
}
