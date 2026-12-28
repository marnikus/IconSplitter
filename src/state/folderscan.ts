// folderscan.ts — opens a tab's folder for one scan (2026-12-26, docs/current/sor/folder-reading.md): read through the
// helper when it can (lib/diskview), by the browser as before when not. The log says so, and why.
import { membersOf } from "../lib/combinedroot";
import { folderClient, type DiskSave } from "../lib/diskclient";
import { replaceFiles } from "../lib/disksave";
import { openView, type ViewResult } from "../lib/diskview";
import type { DirHandleLike } from "../lib/fs";
import { ANSWER_MS, boundRootPathInfo, resolveRootPath, withinMs } from "../lib/knownroots";
import { log } from "../log/logstore";
import { libraryMode } from "./librarymode";
import { loadBridgeConfig } from "../upload/configstore";

export interface FolderScan { from: DirHandleLike; fast: boolean; close: () => void }

const pathOf = (root: DirHandleLike): string => boundRootPathInfo(root).path;
/** A folder the user gave the browser; anything else (a test's, one part of a root) is read as it is. */
const isPicked = (root: DirHandleLike): boolean => typeof (root as { queryPermission?: unknown }).queryPermission === "function";

/** A folder picked a moment ago: its path is being searched for, and it is worth a short wait — not a long one (2026-11-26). */
async function pathsKnown(root: DirHandleLike): Promise<void> {
  const unknown = membersOf(root).filter((m) => pathOf(m) === "");
  if (unknown.length > 0) await withinMs(Promise.all(unknown.map((m) => resolveRootPath(m).catch(() => null))), ANSWER_MS);
}
const viewIo = () => ({ client: folderClient(loadBridgeConfig().url), pathOf });

async function openNow(root: DirHandleLike, dirs?: readonly string[]): Promise<ViewResult> {
  await pathsKnown(root);
  return openView(root, viewIo(), dirs);
}

/** Never fails: `from` is the folder to read, `fast` = through the helper. `dirs`: only these folders of it are read. */
export async function openFolder(root: DirHandleLike, dirs?: readonly string[]): Promise<FolderScan> {
  const plain: FolderScan = { from: root, fast: false, close: () => undefined };
  if (!isPicked(root)) return plain;
  if (libraryMode() === "database") log({ level: "warn", feature: "folder", action: "read-on-database", detail: "A folder was read while the app is on 🗄 Database — only work begun on 📁 Folders does that" });
  const got = await openNow(root, dirs).catch((): ViewResult => ({ ok: false, why: "the folder could not be opened" }));
  if (got.ok) return { from: got.root, fast: true, close: got.close };
  if (dirs === undefined) log({ feature: "folder", action: "read-by-browser", detail: `The folder is read by the browser, which is slower: ${got.why}` });
  return plain;
}

/** From this many files on, a folder the helper does not know yet is shown to it. */
const MANY = 8;

/** Icons' own records replaced through the helper (2026-12-26, lib/disksave.ts); answers those it did not: the browser writes them. */
export async function replaceTexts(root: DirHandleLike, files: readonly DiskSave[]): Promise<readonly DiskSave[]> {
  if (!isPicked(root) || files.length === 0) return files;
  const many = files.length >= MANY;
  if (many) await pathsKnown(root);
  return replaceFiles(root, files, viewIo(), many).catch(() => files);
}

/** One scan on the opened folder. */
export async function inFolder<T>(root: DirHandleLike, scan: (from: DirHandleLike) => Promise<T>): Promise<T> {
  const folder = await openFolder(root);
  try { return await scan(folder.from); } finally { folder.close(); }
}
