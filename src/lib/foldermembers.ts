// foldermembers.ts — which added folder each listed item comes from (2026-12-03,
// user: filter the list by the folders added as root). A combined root merges
// same-named folders, so a path alone does not say its folder. Membership is
// probed per DIRECTORY: a directory only one member has settles every file in
// it; only where several members share it is each file probed, and the first
// member holding it wins (combinedroot's rule). Directory handles are cached
// per member, so the cost is about directories × members, not items × depth.
// The filter only HIDES items; unchecking a folder in the Folders menu takes it
// out of the scan instead.

import { foldersOf, membersOf } from "./combinedroot";
import type { DirHandleLike } from "./fs";
import { isInverted, pickedOf, type Multi } from "./multifilter";

const orNull = <T>(work: Promise<T>): Promise<T | null> => work.catch(() => null);
const dirOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** One member's folder handles by path, each looked up once. */
function dirLookup(member: DirHandleLike): (path: string) => Promise<DirHandleLike | null> {
  const cache = new Map<string, Promise<DirHandleLike | null>>([["", Promise.resolve(member)]]);
  const get = (path: string): Promise<DirHandleLike | null> => {
    const hit = cache.get(path);
    if (hit) return hit;
    const made = get(dirOf(path)).then((parent) => (parent === null ? null : orNull(parent.getDirectoryHandle(nameOf(path)))));
    cache.set(path, made);
    return made;
  };
  return get;
}

/** The files of one directory → the member each comes from (first holder wins where several share it). */
async function settleDir(files: readonly string[], holders: Array<{ at: number; dir: DirHandleLike }>, out: Map<string, number>): Promise<void> {
  if (holders.length === 1) { for (const f of files) out.set(f, holders[0].at); return; }
  for (const f of files) {
    for (const h of holders) {
      if ((await orNull(h.dir.getFileHandle(nameOf(f)))) !== null) { out.set(f, h.at); break; }
    }
  }
}

/** path → index of the checked member it comes from; empty for a plain folder. Paths held by none are left out. */
export async function folderMembership(root: DirHandleLike, paths: readonly string[]): Promise<Map<string, number>> {
  const members = membersOf(root);
  const out = new Map<string, number>();
  if (members.length < 2) return out;
  const byDir = new Map<string, string[]>();
  for (const p of paths) if (p !== "") byDir.set(dirOf(p), [...(byDir.get(dirOf(p)) ?? []), p]);
  const lookups = members.map(dirLookup);
  for (const [dir, files] of byDir) {
    const found = await Promise.all(lookups.map((look) => look(dir)));
    const holders = found.flatMap((d, at) => (d === null ? [] : [{ at, dir: d }]));
    if (holders.length > 0) await settleDir(files, holders, out);
  }
  return out;
}

/** The filter's options: one per checked folder ("folder:N"), named; none for a single folder. */
export function folderLabels(root: DirHandleLike | null): Array<[string, string]> {
  if (root === null) return [];
  const names = foldersOf(root).filter((f) => f.on).map((f) => f.handle.name);
  if (names.length < 2) return [];
  return names.map((name, i) => {
    const before = names.slice(0, i).filter((n) => n === name).length;
    return [`folder:${i}`, before === 0 ? name : `${name} (${before + 1})`];
  });
}

/** Is the item in one of the picked folders? Not known yet, or no picked folder still listed: shown. */
export function inFolders(path: string, want: Multi<string> | undefined, folderOf: ReadonlyMap<string, number> | undefined): boolean {
  const picked = pickedOf(want, "all").filter((w) => w.startsWith("folder:")).map((w) => Number(w.slice(7)));
  if (picked.length === 0 || folderOf === undefined) return true;
  const at = folderOf.get(path);
  if (at === undefined) return true;
  if (isInverted(want)) return !picked.some((p) => p === at); // 2026-12-08: every folder but the picked ones
  const listed = new Set(folderOf.values());
  return picked.some((p) => p === at) || !picked.some((p) => listed.has(p));
}
