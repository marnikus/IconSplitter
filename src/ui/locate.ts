// locate.ts — every tab's "Location" (2026-11-16). The full path is always copied
// (a file's own path when the item is a file, else the folder's), and the local
// helper opens Windows Explorer at it — the file selected in its folder
// (POST /open-folder, tools/bridge/openfolder.mjs). A browser cannot open
// Explorer by itself, so without the helper — or before the folder's full path
// was captured (Ctrl+Shift+C in Explorer when picking it) — the path is still
// copied and the message says exactly why (RULE 9). Path texts come from
// lib/copypath + lib/rootpath, so every tab names the same place.
import { probePath, type DirHandleLike } from "../lib/fs";
import { splitOutputBase } from "../lib/copypath";
import { homeRootOf } from "../lib/combinedroot";
import { boundRootPathInfo } from "../lib/knownroots";
import { folderCopyText, normalizeRootPath } from "../lib/rootpath";
import { loadBridgeConfig } from "../upload/configstore";

type Say = (msg: string, err?: boolean) => void;

/** A full Windows / UNC / POSIX path — only those can be opened. */
const isFullPath = (p: string) => /^[A-Za-z]:|^\\\\|^\//.test(p);
/** The last segment names a file (it has an extension). */
const looksLikeFile = (rel: string) => /\.[A-Za-z0-9]{1,6}$/.test(rel.split("/").pop() ?? "");

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** Asks the helper to open `folder` (selecting `file`); null = opened, else the reason. */
export async function openInExplorer(folder: string, file?: string): Promise<string | null> {
  try {
    const res = await fetch(`${loadBridgeConfig().url}/open-folder`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(file === undefined ? { path: folder } : { path: folder, select: file }),
    });
    const out = (await res.json().catch(() => ({}))) as { ok?: boolean; reason?: string };
    return out.ok === true ? null : out.reason ?? `the helper answered HTTP ${res.status}`;
  } catch {
    return "the helper is not running (start run_app.bat)";
  }
}

/** Copies `text`, then opens the place when its full path is known; one honest message. */
export async function revealPath(p: { folder: string; file?: string; say: Say }): Promise<void> {
  const text = p.file ?? p.folder;
  const copied = await copy(text);
  const copyNote = copied ? "path copied" : "the path could not be copied";
  if (!isFullPath(p.folder)) {
    // not opened is said as a problem (2026-12-01): it used to look like success and nothing happened
    p.say(`Not opened — the folder's full path is unknown (start the local helper, then Rescan). ${copied ? "Path copied" : "Could not copy the path"}: ${text}`, true);
    return;
  }
  const failed = await openInExplorer(p.folder, p.file);
  p.say(failed === null ? `Opened in Explorer · ${copyNote}: ${text}` : `Not opened in Explorer — ${failed}. ${copied ? "Path copied" : "Path"}: ${text}`, failed !== null);
}

/** This folder's captured path, else its name. */
function baseOf(handle: DirHandleLike | null): string {
  return handle === null ? "" : boundRootPathInfo(handle).path || handle.name;
}

/** True when the file at `relPath` exists under `handle` (only an existing file is copied / selected). */
async function fileExists(handle: DirHandleLike | null, relPath: string): Promise<boolean> {
  if (handle === null || !looksLikeFile(relPath)) return false;
  const cut = relPath.lastIndexOf("/");
  const dir = await probePath(handle, cut < 0 ? "" : relPath.slice(0, cut));
  if (dir === null) return false;
  try { await dir.getFileHandle(relPath.slice(cut + 1), { create: false }); return true; } catch { return false; }
}

/**
 * Where an item under a scanned folder is: its folder, and — for an EXISTING file — the file's own path. With
 * combined folders (2026-12-01) the place is the member folder that really holds it: a combined root has no
 * path of its own, and the relative text it gave could not be opened.
 */
export async function placeOf(handle: DirHandleLike | null, relPath: string): Promise<{ folder: string; file?: string }> {
  const home = handle === null ? null : await homeRootOf(handle, relPath);
  const base = baseOf(home);
  const folder = folderCopyText(base, relPath);
  const file = base !== "" && await fileExists(home, relPath) ? normalizeRootPath(`${base}/${relPath}`) : undefined;
  return file === undefined ? { folder } : { folder, file };
}

/** An item under a scanned folder: an EXISTING file's own path copied and selected in its folder; else its folder. */
export async function locateFolder(handle: DirHandleLike | null, relPath: string, say: Say): Promise<void> {
  await revealPath({ ...(await placeOf(handle, relPath)), say });
}

/** A processed row's split folder (relative to the split output). */
export async function locateSplitFolder(dest: DirHandleLike | null, root: DirHandleLike | null, outRel: string, say: Say): Promise<void> {
  await revealPath({ folder: normalizeRootPath(`${splitOutputBase(dest, root)}/${outRel}`), say });
}
