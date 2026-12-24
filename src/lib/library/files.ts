// library/files.ts — the JSON files the app writes into the user's folders, kept in the
// library database by the helper (2026-12-24, tools/bridge/library/files.mjs, filesync.mjs;
// docs/current/sor/state-files.md). Nothing here throws.
import { ask } from "./client";

/** `missing`: lost files whose folder is still there; `gone`: removed together with their folder. */
export interface KeptRoot { root: string; files: number; missing: number; gone: number; checkedAt: string | null; note: string | null }

export const keepFiles = (root: string, url: string) => ask<{ root: string }>("/library/files/keep", { root }, url);
export const keptFiles = (url: string) => ask<{ roots: KeptRoot[] }>("/library/files/status", {}, url);
export const restoreFiles = (root: string, url: string) => ask<{ restored: number; roots: KeptRoot[] }>("/library/files/restore", { root }, url);
