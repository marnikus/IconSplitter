// diskview.ts — a folder as a scan reads it through the helper (2026-12-26, docs/current/sor/folder-reading.md). To the
// scan it is a folder like any other (lib/fs `DirHandleLike`), so every rule of every scan stays as it was; what is in it,
// the sizes, the times and the JSON / SVG texts come from the helper. Writing, pictures and all that is in doubt go to the
// browser's own handle, and after the scan (`close`) everything does.
import { membersOf, withMembers } from "./combinedroot";
import type { DiskDir, DiskText, FolderClient } from "./diskclient";
import type { DirHandleLike, FileHandleLike, Stamp } from "./fs";
import { breather } from "./yield";

const TEXT = /\.(json|svg)$/i;
const FOLDER = -1;
const join = (dir: string, name: string): string => (dir === "" ? name : `${dir}/${name}`);
const noSuch = (name: string) => new DOMException(`"${name}" is not in this folder`, "NotFoundError");

/** One folder of the list. `lower`: its names in small letters, made when a name is not found as it is written. */
interface Folder { names: Map<string, Stamp>; lower: Set<string> | null }

/** What the helper listed: every folder of the root, or only the asked ones and the way to them. */
class Listing {
  private readonly raw: Map<string, DiskDir[1]>;
  private readonly made = new Map<string, Folder>();
  private readonly way = new Set<string>();
  constructor(dirs: readonly DiskDir[], asked: readonly string[] = []) {
    this.raw = new Map(dirs);
    // an asked folder that is not here is no way: of two folders opened as one, only one may have it (2026-12-26)
    for (const dir of asked) if (this.raw.has(dir)) for (let at = dir.indexOf("/"); ; at = dir.indexOf("/", at + 1)) { this.way.add(at < 0 ? dir : dir.slice(0, at)); if (at < 0) break; }
  }
  folder(path: string): Folder | null {
    const known = this.made.get(path), raw = this.raw.get(path);
    if (known !== undefined || raw === undefined) return known ?? null;
    const names = new Map<string, Stamp>();
    for (let i = 0; i < raw.length; i += 3) names.set(raw[i] as string, { size: raw[i + 1] as number, mtime: raw[i + 2] as number });
    const folder: Folder = { names, lower: null };
    this.made.set(path, folder);
    return folder;
  }
  /** "ask" = the list cannot tell: the browser is asked. */
  kindOf(dir: string, name: string): "dir" | "file" | "none" | "ask" {
    const folder = this.folder(dir);
    if (folder === null) return this.way.has(join(dir, name)) ? "dir" : "ask";
    const found = folder.names.get(name);
    if (found !== undefined) return found.size === FOLDER ? "dir" : "file";
    folder.lower ??= new Set([...folder.names.keys()].map((n) => n.toLowerCase()));
    return folder.lower.has(name.toLowerCase()) ? "ask" : "none";
  }
}

type Ask = (files: string[]) => Promise<Array<DiskText | null> | null>;
/** Two such requests are on their way at once (`readsAtOnce`): the page works on one while the helper reads the next. */
const PER_REQUEST = 200;

/** The texts asked for in one moment go as one request. After a request without an answer nothing more is asked. `keep`: a text asked for again is the one read before. */
class Texts {
  private waiting: Array<{ path: string; done: (text: DiskText | null) => void }> = [];
  private readonly turn = new MessageChannel(); // not a timer: those are slowed down in a tab in the background
  off = false;
  private readonly kept = new Map<string, Promise<DiskText | null>>();
  private readonly breathe = breather(); // 200 texts arrive together, and whoever gets one works on it at once
  constructor(private readonly ask: Ask, private readonly keep: boolean) { this.turn.port1.onmessage = () => { void this.send(); }; }
  get(path: string): Promise<DiskText | null> {
    if (this.off) return Promise.resolve(null);
    const known = this.kept.get(path);
    if (known !== undefined) return known;
    const next = this.next(path);
    if (this.keep) this.kept.set(path, next);
    return next;
  }
  private next(path: string): Promise<DiskText | null> {
    return new Promise((done) => { if (this.waiting.push({ path, done }) === 1) this.turn.port2.postMessage(0); });
  }
  private async send(): Promise<void> {
    const batch = this.waiting.splice(0, PER_REQUEST);
    if (this.waiting.length > 0) this.turn.port2.postMessage(0);
    const got = await this.ask(batch.map((b) => b.path)).catch(() => null);
    if (got === null) this.off = true;
    for (const [i, b] of batch.entries()) { await this.breathe(); b.done(got?.[i] ?? null); }
  }
  /** Whoever still waits reads with the browser. */
  close(): void { this.off = true; this.turn.port1.close(); for (const w of this.waiting.splice(0)) w.done(null); }
}

/** What all handles of one view look at: the newest scan's list, or nothing between scans. */
class Disk {
  listing: Listing | null = null;
  texts: Texts | null = null;
  scans = 0;
  /** `keep` for a look at some folders, which is short: a file changed meanwhile announces itself. */
  start(listing: Listing, ask: Ask, keep: boolean): void {
    this.listing = listing;
    if (this.texts === null || this.texts.off) this.texts = new Texts(ask, keep); // another scan of this folder may be on: it goes on with its own
    this.scans += 1;
  }
  end(): void {
    this.scans -= 1;
    if (this.scans > 0) return;
    this.texts?.close();
    this.listing = null; this.texts = null;
  }
}

/** A file whose bytes are here already: reading it is no call into the browser. */
class ReadFile extends File {
  private readonly held: DiskText["bytes"]; // not `bytes`: that is a method of every File
  constructor(name: string, text: DiskText) {
    super([text.bytes], name, { lastModified: text.mtime, type: /\.svg$/i.test(name) ? "image/svg+xml" : "application/json" });
    this.held = text.bytes;
  }
  override text(): Promise<string> { return Promise.resolve(new TextDecoder().decode(this.held)); }
  override arrayBuffer(): Promise<ArrayBuffer> { return Promise.resolve(this.held.slice().buffer); }
}

/** The browser's own handle, looked up when it is first needed. */
class Real<T> {
  private found: Promise<T> | null = null;
  constructor(private readonly look: () => Promise<T>) {}
  get(): Promise<T> {
    if (this.found === null) {
      const next = this.look();
      this.found = next;
      next.catch(() => { if (this.found === next) this.found = null; });
    }
    return this.found;
  }
}

class ViewFile implements FileHandleLike {
  readonly kind = "file" as const;
  constructor(private readonly disk: Disk, private readonly dir: string, readonly name: string, private readonly real: Real<FileHandleLike>) {}
  stamp(): Stamp | null {
    const known = this.disk.listing?.folder(this.dir)?.names.get(this.name);
    return known === undefined || known.size < 0 ? null : known;
  }
  async getFile(): Promise<File> {
    const text = TEXT.test(this.name) ? await this.disk.texts?.get(join(this.dir, this.name)) ?? null : null;
    return text === null ? (await this.real.get()).getFile() : new ReadFile(this.name, text);
  }
  async createWritable() { return (await this.real.get()).createWritable(); }
}

class ViewDir implements DirHandleLike {
  readonly kind = "directory" as const;
  constructor(private readonly disk: Disk, private readonly path: string, readonly name: string, private readonly real: Real<DirHandleLike>) {}
  get together(): boolean { return this.disk.texts?.off === false; }
  private dir(name: string): ViewDir { return new ViewDir(this.disk, join(this.path, name), name, new Real(async () => (await this.real.get()).getDirectoryHandle(name))); }
  private file(name: string): ViewFile { return new ViewFile(this.disk, this.path, name, new Real(async () => (await this.real.get()).getFileHandle(name))); }
  private kindOf(name: string, create: boolean | undefined) { return create === true ? "ask" : this.disk.listing?.kindOf(this.path, name) ?? "ask"; }

  async getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandleLike> {
    const kind = this.kindOf(name, opts?.create);
    if (kind === "none") throw noSuch(name);
    return kind === "dir" ? this.dir(name) : (await this.real.get()).getDirectoryHandle(name, opts);
  }
  async getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandleLike> {
    const kind = this.kindOf(name, opts?.create);
    if (kind === "none") throw noSuch(name);
    return kind === "file" ? this.file(name) : (await this.real.get()).getFileHandle(name, opts);
  }
  async *entries(): AsyncIterableIterator<[string, DirHandleLike | FileHandleLike]> {
    const listed = this.disk.listing?.folder(this.path);
    if (listed === undefined || listed === null) { yield* (await this.real.get()).entries(); return; }
    for (const [name, stamp] of listed.names) yield [name, stamp.size === FOLDER ? this.dir(name) : this.file(name)];
  }
  async removeEntry(name: string, opts?: { recursive?: boolean }): Promise<void> { await (await this.real.get()).removeEntry?.(name, opts); }
  async isSameEntry(other: DirHandleLike): Promise<boolean> {
    return other === this || (await (await this.real.get()).isSameEntry?.(other instanceof ViewDir ? await other.real.get() : other)) === true;
  }
}

export interface ViewIo { client: FolderClient; pathOf: (root: DirHandleLike) => string }
export interface OpenView { ok: true; root: DirHandleLike; close: () => void }
export type ViewResult = OpenView | { ok: false; why: string };

/** Per real folder: its one view (what is remembered per folder keeps working), the helper's key, a path that was the wrong one. */
interface Home { disk: Disk; view: ViewDir; key: string | null; wrong: string | null }
const homes = new WeakMap<DirHandleLike, Home>();
const homeOf = (root: DirHandleLike): Home => {
  let home = homes.get(root);
  if (home === undefined) { home = newHome(root); homes.set(root, home); }
  return home;
};
function newHome(root: DirHandleLike): Home {
  const disk = new Disk();
  return { disk, view: new ViewDir(disk, "", root.name, new Real(() => Promise.resolve(root))), key: null, wrong: null };
}

const NO_HELPER = "the helper does not answer";
type Asking = { queryPermission?: (o: { mode: string }) => Promise<string> };

/** Shows the helper that `path` is this very folder: an empty file made here must be there. Null = the key is in `home`, else why not. */
async function prove(root: DirHandleLike, home: Home, path: string, client: FolderClient): Promise<string | null> {
  if (home.wrong === path) return "the known path is not the folder that is open";
  if (await (root as Asking).queryPermission?.({ mode: "readwrite" }) !== "granted") return "the browser may not write in the folder (yet)";
  if (!(await client.ready())) return NO_HELPER;
  const name = `.check-${[...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("")}.tmp`;
  try {
    await root.getFileHandle(name, { create: true });
    home.key = await client.open(path, name);
  } finally {
    await root.removeEntry?.(name).catch(() => undefined);
  }
  if (home.key === null) home.wrong = path;
  return home.key === null ? "the known path is not the folder that is open" : null;
}

/** The helper's key of a folder; `show`: one it does not know yet is shown to it. Null = the browser has to do the work. */
export async function helperKey(root: DirHandleLike, io: ViewIo, show: boolean): Promise<string | null> {
  const home = homeOf(root), path = io.pathOf(root);
  if (home.key === null && show && path !== "") await prove(root, home, path, io.client).catch(() => null);
  return home.key;
}
export const forgetHelperKey = (root: DirHandleLike): void => { homeOf(root).key = null; };

async function openOne(root: DirHandleLike, io: ViewIo, dirs?: readonly string[]): Promise<ViewResult> {
  const path = io.pathOf(root), known = homeOf(root);
  if (path === "") return { ok: false, why: "the folder's full path is not known" };
  for (let attempt = 0; attempt < 2; attempt++) { // a second time when the helper was started anew and has forgotten the key
    const no = known.key === null ? await prove(root, known, path, io.client) : null;
    if (no !== null) return { ok: false, why: no };
    const key = known.key!, list = await io.client.list(key, dirs);
    if (list === null) { known.key = null; continue; }
    const home = dirs === undefined ? known : newHome(root);
    home.disk.start(new Listing(list, dirs), (files) => io.client.read(known.key ?? key, files), dirs !== undefined);
    let open = true;
    return { ok: true, root: home.view, close: () => { if (open) { open = false; home.disk.end(); } } };
  }
  return { ok: false, why: NO_HELPER };
}

const reading = new WeakMap<DirHandleLike, { view: DirHandleLike; scans: number }>();
/** The view of `root` while a scan has it open, else `root` itself: for a reader that is not handed the view. */
export const nowReading = (root: DirHandleLike): DirHandleLike => reading.get(root)?.view ?? root;

const combined = new WeakMap<DirHandleLike, { members: readonly DirHandleLike[]; view: DirHandleLike }>();
/** The same view object for the same members, scan after scan. */
function combinedView(root: DirHandleLike, members: readonly DirHandleLike[]): DirHandleLike {
  const known = combined.get(root);
  if (known !== undefined && known.members.every((m, i) => m === members[i])) return known.view;
  const view = withMembers(root, members);
  combined.set(root, { members, view });
  return view;
}

/** Opens `root` for one scan (`dirs`: only these folders are listed). Close it when the scan is done; `why` = the browser reads it. */
export async function openView(root: DirHandleLike, io: ViewIo, dirs?: readonly string[]): Promise<ViewResult> {
  const members = membersOf(root);
  const got = await Promise.all(members.map((m) => openOne(m, io, dirs).catch((): ViewResult => ({ ok: false, why: "the folder could not be opened" }))));
  const first = got[0];
  if (!got.some((g) => g.ok)) return first;
  const view = members[0] === root && first.ok ? first.root : combinedView(root, got.map((g, i) => (g.ok ? g.root : members[i])));
  const closeAll = () => { for (const g of got) if (g.ok) g.close(); };
  if (dirs !== undefined) return { ok: true, root: view, close: closeAll };
  reading.set(root, { view, scans: (reading.get(root)?.scans ?? 0) + 1 });
  let open = true;
  return { ok: true, root: view, close: () => {
    if (!open) return;
    open = false;
    const now = reading.get(root);
    if (now !== undefined && (now.scans -= 1) === 0) reading.delete(root);
    closeAll();
  } };
}
