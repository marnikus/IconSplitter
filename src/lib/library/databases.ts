// library/databases.ts — which database file the helper works from, and the
// user's other ones (2026-12-22, tools/bridge/library/databases.mjs). Like
// client.ts, nothing here throws: a refusal is an answer with its reason.
import { ask, type LibraryAnswer, type LibraryCounts } from "./client";

export interface LibraryDatabase {
  path: string; name: string; current: boolean; exists: boolean; bytes: number; modifiedAt: string | null;
  counts: LibraryCounts | null;
  /** Why it cannot be used (missing, not one of ours, a newer version), or null. */
  reason: string | null;
}
/** `pinned`: the helper was started with a file of its own (`--library`), which it takes again at its next start. */
export interface LibraryDatabases { current: string; folder: string; pinned: boolean; databases: LibraryDatabase[] }

type Answer = Promise<LibraryAnswer<LibraryDatabases>>;
export const listDatabases = (base?: string): Answer => ask("/library/databases", undefined, base);
export const linkDatabaseFile = (path: string, base?: string): Answer => ask("/library/databases/use", { path }, base);
export const createDatabaseFile = (path: string, base?: string): Answer => ask("/library/databases/create", { path }, base);
export const forgetDatabaseFile = (path: string, base?: string): Answer => ask("/library/databases/forget", { path }, base);
export const backupDatabase = (base?: string) => ask<{ file: string }>("/library/databases/backup", {}, base);
