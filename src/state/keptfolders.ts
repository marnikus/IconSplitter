// keptfolders.ts — tells the helper which folders the app works in, so their JSON files
// are kept in the database too (2026-12-24, docs/current/sor/state-files.md). Only a
// folder whose full path is known (lib/rootstore.ts): the helper reads the disk itself.
import { keepFiles } from "../lib/library/files";
import { currentDatabase, databaseUrl } from "./dbstate";

const told = new Set<string>();

/** Once per page and folder; the helper goes on by itself, also after it starts again. */
export function keepFolder(path: string): void {
  if (path === "" || currentDatabase() === null || told.has(path)) return;
  told.add(path);
  void keepFiles(path, databaseUrl()).then((got) => { if (!got.ok) told.delete(path); });
}

/** Tests: a page that was loaded anew. */
export const forgetKeptFolders = (): void => told.clear();
