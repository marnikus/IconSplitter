// fs.ts — File System Access adapter (thin; RULE 23 never-overwrite).
// Owns: reading a directory tree into scan.TreeNode, probing names, creating
// nested dirs, non-overwriting file writes, and file copy. Structural
// interfaces let tests run this logic against in-memory fakes (RULE 8).
// A read that fails is reported as an error state — never as a zero size
// (design D3): a File object also becomes unreadable the moment the file on
// disk changes, which is exactly what a concurrent write looks like.

import type { TreeNode } from "./scan";
import { createLimiter, type Limiter } from "./limiter";
import { breather, type Breathe } from "./yield";

export interface WritableLike {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}

/** A file's size and time of last change. */
export interface Stamp { size: number; mtime: number }

export interface FileHandleLike {
  kind: "file";
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<WritableLike>;
  /** What a listing already told (lib/diskview, a folder read through the helper): no file call. Null = not known. */
  stamp?(): Stamp | null;
}

export interface DirHandleLike {
  kind: "directory";
  name: string;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandleLike>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandleLike>;
  entries(): AsyncIterable<[string, DirHandleLike | FileHandleLike]>;
  /** Real FS handles remove files and (with `recursive`) whole subfolders. */
  removeEntry?(name: string, opts?: { recursive?: boolean }): Promise<void>;
  /** The platform's identity question — a captured path binds to a folder, not a name (I-63). */
  isSameEntry?(other: DirHandleLike): Promise<boolean>;
  /** Reads asked for together are answered together (lib/diskview, a folder read through the helper). */
  readonly together?: boolean;
}

/** Reads one scan keeps in flight: `browser` of them where each is a call of its own, many where they go as one request. */
export const readsAtOnce = (root: DirHandleLike, browser: number): number => (root.together === true ? 400 : browser);

/**
 * How many listings / file opens one walk keeps in flight (2026-11-06). The
 * walk used to do them one at a time — thousands of sequential round trips on
 * a 1000-pair folder. The result is identical: same nodes, same order.
 */
export const WALK_CONCURRENCY = 24;

/** Every handle a walk met, by root-relative path ("" = the root): later reads use them instead of walking the path again. */
export interface WalkHandles { dirs: Map<string, DirHandleLike>; files: Map<string, FileHandleLike> }
export const newWalkHandles = (): WalkHandles => ({ dirs: new Map(), files: new Map() });

/**
 * What a walk may skip (2026-12-01, scan speed): `stat` — only files it accepts are asked for their size and
 * time (each is a call into the browser; the others are listed with size 0 / time 0). `handles` — filled with
 * every folder (ignored ones too: they are known to exist) and file met.
 */
export interface WalkOptions { stat?: (name: string, path: string) => boolean; handles?: WalkHandles }

/** `breathe` (2026-12-26): a folder listed by the helper is walked without waiting, and the page must still get its turns. */
interface Walk { ignore: string[]; limit: Limiter; opts: WalkOptions; breathe: Breathe }

/** Recursively snapshots a directory into a TreeNode (files get size/mtime). */
export async function readDirTree(root: DirHandleLike, ignore: string[], opts: WalkOptions = {}): Promise<TreeNode> {
  const walk: Walk = { ignore, limit: createLimiter(WALK_CONCURRENCY), opts, breathe: breather() };
  opts.handles?.dirs.set("", root);
  return { name: root.name, dir: true, children: await readChildren(root, "", walk) };
}

async function readChildren(dir: DirHandleLike, at: string, walk: Walk): Promise<TreeNode[]> {
  // The slot is held only while listing, never while the children are walked.
  const handles = await walk.limit(async () => {
    const list: (DirHandleLike | FileHandleLike)[] = [];
    for await (const [, handle] of dir.entries()) list.push(handle);
    await walk.breathe();
    return list;
  });
  const nodes = await Promise.all(handles.map((handle) => toNode(handle, at === "" ? handle.name : `${at}/${handle.name}`, walk)));
  return nodes.filter((node): node is TreeNode => node !== null);
}

async function dirNode(handle: DirHandleLike, path: string, walk: Walk): Promise<TreeNode | null> {
  walk.opts.handles?.dirs.set(path, handle);
  if (isIgnored(handle.name, walk.ignore)) return null;
  return { name: handle.name, dir: true, children: await readChildren(handle, path, walk) };
}

/** A file whose size and time are known already costs no wait and no place in the queue. */
function toNode(handle: DirHandleLike | FileHandleLike, path: string, walk: Walk): TreeNode | null | Promise<TreeNode | null> {
  if (handle.kind === "directory") return dirNode(handle, path, walk);
  walk.opts.handles?.files.set(path, handle);
  if (walk.opts.stat !== undefined && !walk.opts.stat(handle.name, path)) return { name: handle.name, dir: false, size: 0, mtime: 0, error: null };
  const known = handle.stamp?.() ?? null;
  if (known !== null) return { name: handle.name, dir: false, size: known.size, mtime: known.mtime, error: null };
  return walk.limit(() => fileNode(handle));
}

/** Two attempts: one immediate retry covers a temp-file swap mid-write. */
const READ_ATTEMPTS = 2;

async function fileNode(handle: FileHandleLike): Promise<TreeNode> {
  const f = await readFile(handle);
  if (f === null) return { name: handle.name, dir: false, size: 0, mtime: 0, error: "unreadable" };
  return { name: handle.name, dir: false, size: f.size, mtime: f.lastModified, error: null };
}

async function readFile(handle: FileHandleLike): Promise<File | null> {
  for (let attempt = 0; attempt < READ_ATTEMPTS; attempt++) {
    try {
      return await handle.getFile();
    } catch {
      // the file is locked or being replaced; the next attempt decides
    }
  }
  return null;
}

/** Where 🗑 puts a removed version (2026-11-16, svg/versionremove.ts): no scan ever walks it. */
export const TRASH_DIR = ".removed versions";

function isIgnored(name: string, ignore: string[]): boolean {
  return name === TRASH_DIR || ignore.some((x) => x.toLowerCase() === name.toLowerCase());
}

/** True when a child of the given kind exists (probe never creates). */
export async function nameExists(kind: "dir" | "file", parent: DirHandleLike, name: string): Promise<boolean> {
  try {
    if (kind === "dir") await parent.getDirectoryHandle(name, { create: false });
    else await parent.getFileHandle(name, { create: false });
    return true;
  } catch {
    return false;
  }
}

/** Creates (or reuses) every segment of a relative dir path. */
export async function ensureDirPath(root: DirHandleLike, relPath: string): Promise<DirHandleLike> {
  let cur = root;
  for (const seg of relPath.split("/").filter(Boolean)) {
    cur = await cur.getDirectoryHandle(seg, { create: true });
  }
  return cur;
}

/** Writes a new file; throws if the name already exists (RULE 23). */
export async function writeFileNew(dir: DirHandleLike, name: string, blob: Blob): Promise<void> {
  if (await nameExists("file", dir, name)) throw new Error(`File exists: ${name}`);
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(blob);
  await w.close();
}

/** Copies a file's bytes into destDir under a new name (no overwrite). */
export async function copyFileTo(src: FileHandleLike, destDir: DirHandleLike, name: string): Promise<void> {
  const file = await src.getFile();
  await writeFileNew(destDir, name, file);
}

/**
 * Overwrites (or creates) a file. Reserved for app-owned metadata such as the
 * per-reference state JSON — user-visible outputs must use writeFileNew (RULE 23).
 */
export async function writeFileOverwrite(dir: DirHandleLike, name: string, blob: Blob): Promise<void> {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(blob);
  await w.close();
}

/** Returns the child file handle, or null when absent. */
export async function tryGetFile(parent: DirHandleLike, name: string): Promise<FileHandleLike | null> {
  try {
    return await parent.getFileHandle(name, { create: false });
  } catch {
    return null;
  }
}

/** Navigates a relative dir path without creating; null if any segment absent. */
export async function probePath(root: DirHandleLike, relPath: string): Promise<DirHandleLike | null> {
  let cur = root;
  for (const seg of relPath.split("/").filter(Boolean)) {
    try {
      cur = await cur.getDirectoryHandle(seg, { create: false });
    } catch {
      return null;
    }
  }
  return cur;
}

/** Reads one file's bytes under the root; null when absent or unreadable. */
export async function readBytesAt(root: DirHandleLike, relPath: string): Promise<Uint8Array | null> {
  const fh = await fileAt(root, relPath);
  if (fh === null) return null;
  try {
    return new Uint8Array(await (await fh.getFile()).arrayBuffer());
  } catch {
    return null;
  }
}

/** Reads UTF-8 text under the root; null when absent or unreadable. */
export async function readTextAt(root: DirHandleLike, relPath: string): Promise<string | null> {
  const bytes = await readBytesAt(root, relPath);
  return bytes === null ? null : new TextDecoder().decode(bytes);
}

/** Whether a file handle exists at a relative path; this does not read the file. */
export async function fileExistsAt(root: DirHandleLike, relPath: string): Promise<boolean> {
  return (await fileAt(root, relPath)) !== null;
}

async function fileAt(root: DirHandleLike, relPath: string): Promise<FileHandleLike | null> {
  const at = relPath.lastIndexOf("/");
  const dir = at < 0 ? root : await probePath(root, relPath.slice(0, at));
  return dir === null ? null : tryGetFile(dir, relPath.slice(at + 1));
}

/**
 * A directory handle that remembers the sub-directory handles it has handed out
 * (2026-11-08, export speed). Every `readTextAt` / `fileExistsAt` / `ensureDirPath`
 * walks its path from the root, one `getDirectoryHandle` round trip per level — a
 * package six folders deep paid ~40 of them per icon. Behind this wrapper a
 * folder is resolved once per batch and shared by every lane; a lookup in flight
 * is shared too. Only SUCCESSFUL lookups are kept (a missing folder is asked
 * again, so one created later is found), `removeEntry` forgets the name, and the
 * wrapper is made per batch and dropped with it, so a handle never outlives the
 * run it was cached for. Files are never cached: every read still opens the file.
 */
const CACHED_DIRS = new WeakSet<DirHandleLike>();

export function withDirCache(dir: DirHandleLike): DirHandleLike {
  if (CACHED_DIRS.has(dir)) return dir;
  const children = new Map<string, Promise<DirHandleLike>>();
  const open = (name: string, create: boolean): Promise<DirHandleLike> => {
    const known = children.get(name);
    if (known !== undefined) return known;
    const pending = dir.getDirectoryHandle(name, { create }).then(withDirCache);
    children.set(name, pending);
    pending.catch(() => { if (children.get(name) === pending) children.delete(name); });
    return pending;
  };
  const wrapped: DirHandleLike = {
    kind: "directory",
    name: dir.name,
    getDirectoryHandle: (name, opts) => open(name, opts?.create === true),
    getFileHandle: (name, opts) => dir.getFileHandle(name, opts),
    entries: () => dir.entries(),
    removeEntry: dir.removeEntry === undefined ? undefined : (name, opts) => {
      children.delete(name);
      return dir.removeEntry!(name, opts);
    },
    isSameEntry: dir.isSameEntry === undefined ? undefined : (other) => dir.isSameEntry!(other),
  };
  CACHED_DIRS.add(wrapped);
  return wrapped;
}

/** Names of every child (dirs and files) of a directory. */
export async function listChildNames(dir: DirHandleLike): Promise<string[]> {
  const out: string[] = [];
  for await (const [name] of dir.entries()) out.push(name);
  return out;
}
