// diskroot.ts — a real folder on the disk, seen twice: through handles like the browser's that note every call, and through
// the helper's own reader. For tests of what goes which way (docs/current/sor/folder-reading.md, folder-saving.md).
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
// @ts-expect-error — a plain .mjs module of the helper
import { createFolderReader } from "../../tools/bridge/folder/disk.mjs";
import type { DiskDir, DiskSaved, DiskText, FolderClient } from "../../src/lib/diskclient";
import type { DirHandleLike, FileHandleLike } from "../../src/lib/fs";

const gone = () => { throw new DOMException("not there", "NotFoundError"); };
const kindOf = (at: string) => { try { return statSync(at).isDirectory() ? "dir" : "file"; } catch { return null; } };

function fileHandle(at: string, calls: string[]): FileHandleLike {
  const name = path.basename(at);
  return {
    kind: "file", name,
    getFile: async () => { calls.push(`read ${name}`); const s = statSync(at); return new File([readFileSync(at)], name, { lastModified: Math.floor(s.mtimeMs) }); },
    createWritable: async () => {
      calls.push(`write ${name}`);
      return { write: async (b: Blob) => writeFileSync(at, Buffer.from(await b.arrayBuffer())), close: async () => undefined };
    },
  };
}

/** The folder at `at` as the browser hands it over; every call that touches the disk is noted in `calls`. */
export function browserFolder(at: string, calls: string[]): DirHandleLike {
  const inside = (name: string) => path.join(at, name);
  return {
    kind: "directory", name: path.basename(at), queryPermission: async () => "granted",
    getDirectoryHandle: async (name: string, o?: { create?: boolean }) => { if (kindOf(inside(name)) !== "dir") { if (o?.create !== true) gone(); mkdirSync(inside(name)); } return browserFolder(inside(name), calls); },
    getFileHandle: async (name: string, o?: { create?: boolean }) => { if (kindOf(inside(name)) !== "file") { if (o?.create !== true) gone(); writeFileSync(inside(name), ""); } return fileHandle(inside(name), calls); },
    async *entries() { calls.push(`list ${path.basename(at)}`); for (const n of readdirSync(at)) yield [n, kindOf(inside(n)) === "dir" ? browserFolder(inside(n), calls) : fileHandle(inside(n), calls)]; },
    removeEntry: async (name: string) => { rmSync(inside(name)); },
  } as unknown as DirHandleLike;
}

/** The helper's real reader behind the page's client. `off`: it is away; `saves`: the files of each save. */
export function helperOf(): { client: FolderClient; seen: { off: boolean; reads: number; saves: string[][] } } {
  const reader = createFolderReader(), seen = { off: false, reads: 0, saves: [] as string[][] };
  const client: FolderClient = {
    ready: async () => !seen.off,
    open: async (p, proof) => (seen.off ? null : (await reader.open(p, proof)).key ?? null),
    list: async (key, dirs) => (seen.off ? null : reader.list(key, dirs).then((r: { dirs: DiskDir[] }) => r.dirs, () => null)),
    read: async (key, files) => { seen.reads += 1; return seen.off ? null : reader.read(key, files) as Promise<Array<DiskText | null>>; },
    replace: async (key, files, make) => { if (seen.off) return null; seen.saves.push(files.map((f) => f.path)); return reader.replace(key, files, make).catch(() => null) as Promise<DiskSaved[] | null>; },
  };
  return { client, seen };
}
