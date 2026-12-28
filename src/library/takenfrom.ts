// takenfrom.ts — the folder an icon is taken from, as the database notes it (2026-12-28,
// docs/current/sor/library-db-folder-label.md): the full path when the app knows it, else the folder's name — then the
// helper finds out which folder of that name it is (tools/bridge/library/folders.mjs).
import { memberHolding, membersOf } from "../lib/combinedroot";
import type { DirHandleLike } from "../lib/fs";
import { boundRootPathInfo } from "../lib/knownroots";

/** `from`: `root` as it is read now (state/folderscan) — the same folders in the same order. `path`: a file of the icon. */
export async function takenFrom(root: DirHandleLike, from: DirHandleLike, path: string): Promise<string> {
  const folders = membersOf(root), holder = folders.length === 1 ? null : await memberHolding(from, path);
  const at = holder === null ? 0 : Math.max(0, membersOf(from).indexOf(holder)), folder = folders[at] ?? root;
  return boundRootPathInfo(folder).path || folder.name;
}
