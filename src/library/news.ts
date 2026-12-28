// news.ts — who is told when the library database's content changed here (split out of approvalsync.ts 2026-12-28).
import type { SheetNews } from "./iconleaves";

/** What is new in the database: these icons (2026-12-25: a listener asks for no more than it needs), or "all" — another database, an import, a revert. `sheets`: what that did to the sheets, when it did something. */
export type LibraryNews = "all" | { saved: readonly string[]; removed: readonly string[]; sheets?: SheetNews };
const listeners = new Set<(news: LibraryNews) => void>();
/** Called after the database's content changed here. */
export function onLibraryChanged(fn: (news: LibraryNews) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Nothing said = the content changed some other way (a revert in the history window): everything may be new. */
export function announceLibraryChanged(news: LibraryNews = "all"): void {
  for (const fn of [...listeners]) fn(news);
}
