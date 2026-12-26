// narrowroot.ts — one folder of a root, seen as that root (2026-12-18). The
// library database follows a single item's approval (library/approvalsync.ts):
// it must find that item's icon by the SAME rules as a full scan, without
// scanning the whole folder tree. `narrowRoot(root, "a/b")` is a root that
// lists only "a", inside it only "b", and from there everything — so a scan
// through it reads one folder and still answers paths relative to the real
// root ("a/b/icon.svg"). Reads by path pass straight through. A folder that is
// not there gives an empty root.
import type { DirHandleLike, FileHandleLike } from "./fs";

class NarrowDir implements DirHandleLike {
  readonly kind = "directory" as const;
  constructor(private readonly real: DirHandleLike, private readonly rest: readonly string[]) {}
  get name(): string { return this.real.name; }
  get together(): boolean { return this.real.together === true; }

  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandleLike> {
    return this.real.getDirectoryHandle(name, opts);
  }

  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandleLike> {
    return this.real.getFileHandle(name, opts);
  }

  /** Only the next folder of the path — never a listing of its siblings. */
  async *entries(): AsyncIterableIterator<[string, DirHandleLike | FileHandleLike]> {
    const [next, ...rest] = this.rest;
    let child: DirHandleLike;
    try { child = await this.real.getDirectoryHandle(next); } catch { return; }
    yield [next, rest.length === 0 ? child : new NarrowDir(child, rest)];
  }
}

/** Made for one look: nothing is remembered for it (selection/paircache). */
export const isNarrow = (root: DirHandleLike): boolean => root instanceof NarrowDir;

/** `root` with only `dirPath` in it ("" = the root itself). */
export function narrowRoot(root: DirHandleLike, dirPath: string): DirHandleLike {
  const parts = dirPath.split("/").filter((p) => p !== "");
  return parts.length === 0 ? root : new NarrowDir(root, parts);
}
