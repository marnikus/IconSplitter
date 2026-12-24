// unsent.ts — changes the database does not have yet, kept in the browser until
// it has them (2026-12-24, docs/current/sor/state-database.md). Written only when
// the helper does not answer or the page closes in the middle of a save; read at
// the next start, delivered, and taken away. One record per window. This and the
// database's address (dbattach.ts) are all of the app's state a browser keeps.
import { isRecord } from "../lib/isrecord";

export const UNSENT_PREFIX = "iconSplitter.unsent.";

/** `base`: the copy it was made from; `sent`: the text that was on its way when the page closed (it may have arrived). */
export interface UnsentItem { key: string; text: string; base: number; sent?: string }
export interface Unsent { slot: string; path: string; at: string; items: UnsentItem[] }

/** False = the browser has no room for them either. */
export function keepUnsent(record: Unsent): boolean {
  try {
    const { slot, ...rest } = record;
    localStorage.setItem(slot, JSON.stringify(rest));
    return true;
  } catch {
    return false;
  }
}

export function dropUnsent(slot: string): void {
  try { localStorage.removeItem(slot); } catch { /* blocked storage: it held nothing either */ }
}

const isItem = (raw: unknown): raw is UnsentItem => isRecord(raw) && typeof raw.key === "string" && typeof raw.text === "string" && typeof raw.base === "number";

function parse(slot: string, text: string | null): Unsent | null {
  try {
    const raw: unknown = JSON.parse(text ?? "null");
    if (!isRecord(raw) || typeof raw.path !== "string" || typeof raw.at !== "string" || !Array.isArray(raw.items)) return null;
    return { slot, path: raw.path, at: raw.at, items: raw.items.filter(isItem) };
  } catch {
    return null;
  }
}

/** What waits for this database, the oldest first; what waits for another one stays until that is used again. */
export function unsentFor(path: string): Unsent[] {
  try {
    const slots = Object.keys(localStorage).filter((k) => k.startsWith(UNSENT_PREFIX));
    return slots.map((slot) => parse(slot, localStorage.getItem(slot))).filter((u): u is Unsent => u !== null && u.path === path)
      .sort((a, b) => a.at.localeCompare(b.at));
  } catch {
    return [];
  }
}
