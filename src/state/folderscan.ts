// folderscan.ts — opens a tab's folder for one scan (2026-12-26, docs/current/sor/folder-reading.md): read through the
// helper when it can (lib/diskview), by the browser as before when not. The log says so, and why.
import { membersOf } from "../lib/combinedroot";
import { folderClient } from "../lib/diskclient";
import { openView, type ViewResult } from "../lib/diskview";
import type { DirHandleLike } from "../lib/fs";
import { ANSWER_MS, boundRootPathInfo, resolveRootPath, withinMs } from "../lib/knownroots";
import { log } from "../log/logstore";
import { loadBridgeConfig } from "../upload/configstore";

export interface FolderScan { from: DirHandleLike; fast: boolean; close: () => void }

const pathOf = (root: DirHandleLike): string => boundRootPathInfo(root).path;
/** A folder the user gave the browser; anything else (a test's, one part of a root) is read as it is. */
const isPicked = (root: DirHandleLike): boolean => typeof (root as { queryPermission?: unknown }).queryPermission === "function";

/** A folder picked a moment ago: its path is being searched for, and it is worth a short wait — not a long one (2026-11-26). */
async function openNow(root: DirHandleLike, dirs?: readonly string[]): Promise<ViewResult> {
  const unknown = membersOf(root).filter((m) => pathOf(m) === "");
  if (unknown.length > 0) await withinMs(Promise.all(unknown.map((m) => resolveRootPath(m).catch(() => null))), ANSWER_MS);
  return openView(root, { client: folderClient(loadBridgeConfig().url), pathOf }, dirs);
}

/** Never fails: `from` is the folder to read, `fast` = through the helper. `dirs`: only these folders of it are read. */
export async function openFolder(root: DirHandleLike, dirs?: readonly string[]): Promise<FolderScan> {
  const plain: FolderScan = { from: root, fast: false, close: () => undefined };
  if (!isPicked(root)) return plain;
  const got = await openNow(root, dirs).catch((): ViewResult => ({ ok: false, why: "the folder could not be opened" }));
  if (got.ok) return { from: got.root, fast: true, close: got.close };
  if (dirs === undefined) log({ feature: "folder", action: "read-by-browser", detail: `The folder is read by the browser, which is slower: ${got.why}` });
  return plain;
}

/** One scan on the opened folder. */
export async function inFolder<T>(root: DirHandleLike, scan: (from: DirHandleLike) => Promise<T>): Promise<T> {
  const folder = await openFolder(root);
  try { return await scan(folder.from); } finally { folder.close(); }
}
