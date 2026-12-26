// combinedroot.ts — several folders opened as ONE root (2026-11-30, user: "add
// several different folders as root, combine them, search results in one group
// — for any tab"). A combined root is a merged VIEW that every scan, read and
// write of the app uses like one folder (lib/fs `DirHandleLike`):
//   * every member's content sits under the same relative paths, so the paths
//     recorded in pair files keep working;
//   * folders of the same name are merged (recursively), and the first member
//     wins a file two of them have;
//   * a file is written where its folder is — in the first member that holds
//     the folder (root level: the first member);
//   * the browser's access is asked for every member in one click.
// It cannot be stored as it is (the browser stores folder handles, not
// objects): `packRoot` / `unpackRoot` keep it as its member folders.

import type { DirHandleLike, FileHandleLike } from "./fs";

type Opts = { create?: boolean };
type Perm = { queryPermission?: (d: unknown) => Promise<string>; requestPermission?: (d: unknown) => Promise<string> };

const notFound = (name: string) => new DOMException(`"${name}" is in none of the combined folders`, "NotFoundError");
const orNull = <T>(work: Promise<T>): Promise<T | null> => work.catch(() => null);

/** An unchecked folder and the place it holds in the list. */
interface Parked { at: number; handle: DirHandleLike }

/** Several real folders seen as one (the root, and every folder two members both have). */
class CombinedDir implements DirHandleLike {
  readonly kind = "directory" as const;
  /** `parked` (2026-12-01): folders of the list that are unchecked — kept, remembered, never read. */
  constructor(readonly name: string, readonly members: readonly DirHandleLike[], readonly parked: readonly Parked[] = []) {}

  get together(): boolean { return this.members.every((m) => m.together === true); }

  async getDirectoryHandle(name: string, opts?: Opts): Promise<DirHandleLike> {
    const found = (await Promise.all(this.members.map((m) => orNull(m.getDirectoryHandle(name))))).filter((d): d is DirHandleLike => d !== null);
    if (found.length > 1) return new CombinedDir(name, found);
    if (found.length === 1) return found[0];
    if (opts?.create !== true) throw notFound(name);
    return this.members[0].getDirectoryHandle(name, { create: true });
  }

  async getFileHandle(name: string, opts?: Opts): Promise<FileHandleLike> {
    for (const m of this.members) {
      const file = await orNull(m.getFileHandle(name));
      if (file !== null) return file;
    }
    if (opts?.create !== true) throw notFound(name);
    return (await this.homeOf(name)).getFileHandle(name, { create: true });
  }

  /** Where a NEW file goes: the member whose files share the longest start of its name (a sidecar lands beside its file); the first on a tie. */
  private async homeOf(name: string): Promise<DirHandleLike> {
    let best = this.members[0], bestLen = 0;
    for (const m of this.members) {
      for await (const [other] of m.entries()) {
        let n = 0;
        while (n < name.length && n < other.length && name[n] === other[n]) n += 1;
        if (n > bestLen) { best = m; bestLen = n; }
      }
    }
    return best;
  }

  async *entries(): AsyncIterableIterator<[string, DirHandleLike | FileHandleLike]> {
    const dirs = new Map<string, DirHandleLike[]>();
    const files = new Set<string>();
    for (const m of this.members) {
      for await (const [name, handle] of m.entries()) {
        if (handle.kind === "directory") dirs.set(name, [...(dirs.get(name) ?? []), handle]);
        else if (!files.has(name)) { files.add(name); yield [name, handle]; }
      }
    }
    for (const [name, list] of dirs) yield [name, list.length === 1 ? list[0] : new CombinedDir(name, list)];
  }

  /** The entry goes from every member that has it. */
  async removeEntry(name: string, opts?: { recursive?: boolean }): Promise<void> {
    const done = await Promise.all(this.members.map((m) => (m.removeEntry === undefined ? null : orNull(m.removeEntry(name, opts).then(() => true)))));
    if (!done.some((x) => x === true)) throw notFound(name);
  }

  async isSameEntry(other: DirHandleLike): Promise<boolean> {
    if (other === this) return true;
    const theirs = other instanceof CombinedDir ? other.members : null;
    if (theirs === null || theirs.length !== this.members.length) return false;
    return (await Promise.all(this.members.map((m, k) => same(m, theirs[k])))).every(Boolean);
  }

  /** Granted only when every member is; the worst answer otherwise. */
  async queryPermission(d: unknown): Promise<string> {
    return worst(await Promise.all(this.members.map((m) => ((m as Perm).queryPermission?.call(m, d) ?? Promise.resolve("granted")).catch(() => "denied"))));
  }

  /** One click asks the browser for every member, one after another. */
  async requestPermission(d: unknown): Promise<string> {
    const answers: string[] = [];
    for (const m of this.members) answers.push(await ((m as Perm).requestPermission?.call(m, d) ?? Promise.resolve("granted")).catch(() => "denied"));
    return worst(answers);
  }
}

const worst = (answers: readonly string[]): string => (answers.includes("denied") ? "denied" : answers.every((a) => a === "granted") ? "granted" : "prompt");

async function same(a: DirHandleLike, b: DirHandleLike): Promise<boolean> {
  if (a === b) return true;
  try { return (await a.isSameEntry?.(b)) === true; } catch { return false; }
}

export const isCombinedRoot = (root: DirHandleLike | null): boolean => root instanceof CombinedDir;

/** The real folders of a root: a combined root's members, else the folder itself. */
export function membersOf(root: DirHandleLike): readonly DirHandleLike[] {
  return root instanceof CombinedDir ? root.members : [root];
}

/** The same combined root over other handles of its members, in their order (lib/diskview: the ones a scan reads). */
export const withMembers = (root: DirHandleLike, members: readonly DirHandleLike[]): DirHandleLike => new CombinedDir(root.name, members);

/** `current` with `added` joined in (flat; a folder already in it is not added twice — the same root comes back). */
export async function combineRoots(current: DirHandleLike, added: DirHandleLike): Promise<DirHandleLike> {
  const members = [...membersOf(current)];
  for (const next of membersOf(added)) {
    if (!(await Promise.all(members.map((m) => same(m, next)))).some(Boolean)) members.push(next);
  }
  const list = foldersOf(current);
  let changed = members.length !== membersOf(current).length;
  // a folder that waits in the list unchecked is checked again instead of added twice (2026-12-01)
  for (const next of membersOf(added)) {
    for (const f of list) if (!f.on && await same(f.handle, next)) { f.on = true; changed = true; }
  }
  if (!changed) return current;
  const fresh = members.filter((m) => !list.some((f) => f.handle === m)).map((handle) => ({ handle, on: true }));
  return rootOf([...list.filter((f) => !fresh.some((x) => x.handle === f.handle)), ...fresh]) ?? current;
}

/** One folder of the list: checked (read) or not. */
export interface ListedFolder { handle: DirHandleLike; on: boolean }

/** Every folder of the list in its order, checked or not (a plain folder: itself, checked). */
export function foldersOf(root: DirHandleLike): ListedFolder[] {
  if (!(root instanceof CombinedDir)) return [{ handle: root, on: true }];
  const out: ListedFolder[] = root.members.map((handle) => ({ handle, on: true }));
  for (const p of [...root.parked].sort((a, b) => a.at - b.at)) out.splice(Math.min(p.at, out.length), 0, { handle: p.handle, on: false });
  return out;
}

/** The root a list makes: null for none checked; the folder itself when it is the only one listed. */
function rootOf(list: readonly ListedFolder[]): DirHandleLike | null {
  const on = list.filter((f) => f.on).map((f) => f.handle);
  if (on.length === 0) return null;
  if (list.length === 1) return on[0];
  const parked = list.flatMap((f, at) => (f.on ? [] : [{ at, handle: f.handle }]));
  return new CombinedDir(on.map((m) => m.name).join(" + "), on, parked);
}

/** Folder `index` of the list checked or unchecked — the same root when that would leave none checked. */
export function withFolderChecked(root: DirHandleLike, index: number, on: boolean): DirHandleLike {
  const list = foldersOf(root).map((f, k) => (k === index ? { ...f, on } : f));
  return rootOf(list) ?? root;
}

/** Folder `index` taken out of the list; when it was the only checked one, what is left is checked. */
export function withoutFolder(root: DirHandleLike, index: number): DirHandleLike {
  const list = foldersOf(root).filter((_, k) => k !== index);
  if (list.length === 0) return root;
  return rootOf(list) ?? rootOf(list.map((f) => ({ ...f, on: true }))) ?? root;
}

/** The member folder that holds the file at `path` ("/"-separated, relative to the root) — the first that does; null when none. */
export async function memberHolding(root: DirHandleLike, path: string): Promise<DirHandleLike | null> {
  const parts = path.split("/").filter((p) => p !== "");
  const file = parts.pop();
  if (file === undefined) return null;
  for (const member of membersOf(root)) {
    let dir: DirHandleLike | null = member;
    for (const part of parts) dir = dir === null ? null : await orNull(dir.getDirectoryHandle(part));
    if (dir !== null && (await orNull(dir.getFileHandle(file))) !== null) return member;
  }
  return null;
}

/** Does `member` hold `path` — as a folder or as a file? */
async function holdsPath(member: DirHandleLike, path: string): Promise<boolean> {
  const parts = path.split("/").filter((p) => p !== "");
  const last = parts.pop();
  if (last === undefined) return true;
  let dir: DirHandleLike | null = member;
  for (const part of parts) dir = dir === null ? null : await orNull(dir.getDirectoryHandle(part));
  if (dir === null) return false;
  return (await orNull(dir.getDirectoryHandle(last))) !== null || (await orNull(dir.getFileHandle(last))) !== null;
}

/**
 * The real folder an item lives in (2026-12-01): a plain root is its own home; of a combined root, the first
 * member that holds `path` (a folder or a file) — the first member when none does. Full paths, Explorer and
 * anything else that needs ONE place on disk start from here.
 */
export async function homeRootOf(root: DirHandleLike, path: string): Promise<DirHandleLike> {
  if (!(root instanceof CombinedDir)) return root;
  for (const member of root.members) if (await holdsPath(member, path)) return member;
  return root.members[0];
}

interface Packed { combined: 1; members: DirHandleLike[]; off?: number[] }
const isPacked = (v: unknown): v is Packed => typeof v === "object" && v !== null && (v as Packed).combined === 1 && Array.isArray((v as Packed).members);

/** What the handle store keeps: a real folder as it is, a combined root as its member folders. */
export function packRoot(root: DirHandleLike): DirHandleLike | Packed {
  if (!(root instanceof CombinedDir)) return root;
  const list = foldersOf(root); // every listed folder in order; `off` = the unchecked places
  return { combined: 1, members: list.map((f) => f.handle), off: list.flatMap((f, k) => (f.on ? [] : [k])) };
}

/** The stored value back as a root; null for a damaged record (RULE 13). */
export function unpackRoot(stored: unknown): DirHandleLike | null {
  if (!isPacked(stored)) return typeof stored === "object" && stored !== null && (stored as DirHandleLike).kind === "directory" ? (stored as DirHandleLike) : null;
  const off = new Set(Array.isArray(stored.off) ? stored.off.filter((n) => Number.isInteger(n)) : []);
  const list = stored.members.map((m, k) => ({ handle: m, on: !off.has(k) })).filter((f) => typeof f.handle === "object" && f.handle !== null && f.handle.kind === "directory");
  if (list.length === 0) return null;
  return rootOf(list) ?? rootOf(list.map((f) => ({ ...f, on: true })));
}
