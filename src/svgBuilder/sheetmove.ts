// sheetmove.ts — moves a sheet folder inside the scanned root (2026-11-22): into
// `_artboard_sheets/.removed versions` when its template or artboard is removed,
// and back on undo. The browser has no folder move, so every file is copied
// byte for byte, then the original folder is removed; the folders above it left
// empty go too — never `_artboard_sheets` itself. A source that is not there is
// nothing to move (already moved, or never made). Files come and go while a
// folder is copied (2026-11-30): the browser writes through a temporary
// `*.crswap` twin, and the app's own sheet.json writer runs in the background —
// a file that vanished is nothing to move, and a folder already gone is removed.
// Any other failure stops the move and names the folder.
import { ensureDirPath, probePath, writeFileOverwrite, type DirHandleLike, type FileHandleLike } from "../lib/fs";
import type { FolderMove } from "../lib/svgBuilder/removal";

const parentOf = (path: string) => path.slice(0, path.lastIndexOf("/"));
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** Read by shape, not by class: a browser error object is not always an `Error` of this page. */
const field = (error: unknown, key: "name" | "message"): string => {
  const v = typeof error === "object" && error !== null ? (error as Record<string, unknown>)[key] : undefined;
  return typeof v === "string" ? v : "";
};
const isGone = (error: unknown): boolean => field(error, "name") === "NotFoundError";
/** The browser's own temporary twin of a file being written: never part of a folder's content. */
const isSwap = (name: string): boolean => name.toLowerCase().endsWith(".crswap");

/** The file's bytes, or null when it is no longer there. */
async function fileOrGone(handle: { getFile(): Promise<File> }): Promise<File | null> {
  try { return await handle.getFile(); } catch (error) { if (isGone(error)) return null; throw error; }
}

/** What one move did besides moving: files it had to leave out, and whether any file was renamed across (then the target is never dropped). */
interface Tally { skipped: number; renamed: boolean }

type Movable = { move?: (dir: DirHandleLike, name: string) => Promise<void> };

/**
 * The file renamed into `to` by the browser itself (2026-12-01) — no copy, so no temporary `.crswap` twin and
 * no longer path: the only way a file whose path is at Windows' limit can move. False when the browser cannot.
 */
async function renamedInto(handle: FileHandleLike, to: DirHandleLike, name: string): Promise<boolean> {
  const move = (handle as Movable).move;
  if (typeof move !== "function") return false;
  try { await move.call(handle, to, name); return true; } catch { return false; }
}

/** One file into `to`: renamed, else copied. A file the target cannot hold (its path too long for the browser's twin) is left out and counted. */
async function moveFile(handle: FileHandleLike, to: DirHandleLike, name: string, tally: Tally): Promise<void> {
  if (isSwap(name)) return;
  if (await renamedInto(handle, to, name)) { tally.renamed = true; return; }
  const file = await fileOrGone(handle);
  if (file === null) return;
  try { await writeFileOverwrite(to, name, file); } catch (error) { if (!isGone(error)) throw error; tally.skipped += 1; }
}

async function copyTree(from: DirHandleLike, to: DirHandleLike, tally: Tally): Promise<void> {
  for await (const [name, handle] of from.entries()) {
    if (handle.kind === "file") { await moveFile(handle, to, name, tally); continue; }
    const sub = await to.getDirectoryHandle(name, { create: true }).catch((error: unknown) => { if (!isGone(error)) throw error; return null; });
    if (sub === null) tally.skipped += 1; // a folder the trash cannot hold: left out as one
    else await copyTree(handle, sub, tally);
  }
}

/** The source folder removed; one that is already gone counts as removed. */
async function removeSource(parent: DirHandleLike, name: string): Promise<void> {
  try { await parent.removeEntry?.(name, { recursive: true }); } catch (error) { if (!isGone(error)) throw error; }
}

const named = (error: unknown, path: string): Error => new Error(`“${path}”: ${field(error, "message") || "the folder refused"}`);

async function isEmpty(dir: DirHandleLike): Promise<boolean> {
  const it = dir.entries()[Symbol.asyncIterator]();
  const first = await it.next();
  await it.return?.();
  return first.done === true;
}

/** The folders above `path` that are empty now, removed upward; `_artboard_sheets` (no slash left) always stays. */
async function pruneEmptyParents(root: DirHandleLike, path: string): Promise<void> {
  for (let dir = parentOf(path); dir.includes("/"); dir = parentOf(dir)) {
    const handle = await probePath(root, dir);
    if (handle === null) continue;
    if (!(await isEmpty(handle))) return;
    await (await probePath(root, parentOf(dir)))?.removeEntry?.(nameOf(dir));
  }
}

async function dropQuietly(root: DirHandleLike, path: string): Promise<void> {
  try { await (await probePath(root, parentOf(path)))?.removeEntry?.(nameOf(path), { recursive: true }); } catch { /* left for the user to clear */ }
}

/** One move. False when its source is not there; a failed copy throws and removes a target it had just made. */
export async function moveSheetFolder(root: DirHandleLike, move: FolderMove, tally: Tally = { skipped: 0, renamed: false }): Promise<boolean> {
  const source = await probePath(root, move.from);
  const parent = await probePath(root, parentOf(move.from));
  if (source === null || parent === null) return false;
  if (parent.removeEntry === undefined) throw new Error("this browser cannot remove folders");
  const fresh = (await probePath(root, move.to)) === null;
  try {
    await copyTree(source, await ensureDirPath(root, move.to), tally);
  } catch (error) {
    if (fresh && !tally.renamed) await dropQuietly(root, move.to); // files renamed across live only there: never dropped
    throw named(error, move.from);
  }
  try { await removeSource(parent, nameOf(move.from)); } catch (error) { throw named(error, move.from); }
  await pruneEmptyParents(root, move.from).catch(() => undefined); // tidying only: never fails a finished move
  return true;
}

/**
 * Every move in order; the first failure stops — what moved stays moved, and a retry skips it. Answers how many
 * files (or folders) could not be kept at the target because the browser could not write them there.
 */
export async function moveSheetFolders(root: DirHandleLike, moves: readonly FolderMove[], tick?: () => void): Promise<number> {
  const tally: Tally = { skipped: 0, renamed: false };
  for (const m of moves) { await moveSheetFolder(root, m, tally); tick?.(); } // `tick` (RULE 28): one folder with its files is done
  return tally.skipped;
}
