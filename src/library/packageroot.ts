// packageroot.ts — the database's packages seen as a folder (2026-12-18, stage 4
// of docs/current/sor/library-db.md). The Upload tab reads and writes everything
// through ONE folder handle (lib/fs `DirHandleLike`): its scan, its previews,
// its uploads, its metadata writes. In Database mode that handle is this
// in-memory tree, built from the database's package list:
//   <exportDir>/export.json  the record; a rewrite is saved to the database
//   <exportDir>/<name>.svg   fetched from the database when first read
//   <exportDir>/<name>.eps   the same
//   <exportDir>/<name>.jpg   never stored (user: "do not store images"):
//                            rendered from the SVG when first read, kept for
//                            the session, rendered again after the SVG or the
//                            record changes
//   <parent>/sheet.json      a sheet package's own sheet document
// so nothing in the tab needs to know where the files come from, and no JPG is
// ever written to disk — there is nothing to clean after an upload.
import type { DirHandleLike, FileHandleLike, WritableLike } from "../lib/fs";
import { isRecord } from "../lib/isrecord";

export interface PackageRow {
  id: string; kind: "icon" | "sheet"; exportDir: string; stem: string; record: unknown;
  svgBytes: number; epsBytes: number; sheet: unknown; updatedAt: string;
}

/** A package as the database takes it. */
export interface PackageSave { id: string; kind: "icon" | "sheet"; exportDir: string; stem: string; record: unknown; svg: string; epsBase64: string | null; sheet: unknown }

export interface PackageIo {
  files(id: string): Promise<{ svg: string; epsBase64: string | null } | null>;
  /** The JPG a stock site gets, drawn from the package's SVG by its record's own settings; null when it cannot be drawn. */
  renderJpeg(svg: string, record: unknown): Promise<Uint8Array | null>;
  save(pkg: PackageSave): Promise<boolean>;
}

type Read = () => Promise<Blob>;
type Wrote = (blob: Blob) => Promise<void>;

class MemFile implements FileHandleLike {
  readonly kind = "file" as const;
  private written: Blob | null = null;
  constructor(readonly name: string, private readonly at: { size: number; mtime: number }, private readonly read: Read | null, private readonly wrote: Wrote | null = null) {}

  /**
   * The file's size and time are known from the package list, so asking for the file (a scan does, for every file)
   * fetches nothing: the content comes from the database — or is rendered — only when it is actually read.
   */
  async getFile(): Promise<File> {
    const content = async (): Promise<Blob> => this.written ?? (this.read === null ? new Blob([]) : await this.read());
    const lazy = {
      name: this.name, lastModified: this.at.mtime, type: "", size: this.written?.size ?? this.at.size,
      text: async () => (await content()).text(),
      arrayBuffer: async () => (await content()).arrayBuffer(),
    };
    return lazy as unknown as File;
  }

  async createWritable(): Promise<WritableLike> {
    const chunks: Blob[] = [];
    return {
      write: async (d: Blob) => { chunks.push(d); },
      close: async () => {
        const blob = new Blob(chunks), before = this.written;
        this.written = blob;
        try { await this.wrote?.(blob); } catch (error) { this.written = before; throw error; } // not saved: it stays as it was
        this.at.mtime = Date.now();
      },
    };
  }

  /** The source changed (a new SVG): what was written or rendered before no longer stands. */
  forget(): void { this.written = null; }
}

/** A picture: a real file, so a preview can show it; its bytes are asked for when it is opened (Generate SVG on 🗄 Database). */
class PictureFile implements FileHandleLike {
  readonly kind = "file" as const;
  constructor(readonly name: string, private readonly at: { size: number; mtime: number }, private readonly read: () => Promise<Blob | null>) {}
  async getFile(): Promise<File> {
    const blob = await this.read();
    if (blob === null) throw new DOMException(`"${this.name}" is not in the library database`, "NotFoundError");
    return new File([blob], this.name, { type: blob.type, lastModified: this.at.mtime });
  }
  async createWritable(): Promise<WritableLike> { throw new DOMException("a picture of the library database is not written here", "NotAllowedError"); }
}

class MemDir implements DirHandleLike {
  readonly kind = "directory" as const;
  readonly children = new Map<string, MemDir | MemFile | PictureFile>();
  constructor(readonly name: string) {}

  async getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandleLike> {
    const hit = this.children.get(name);
    if (hit instanceof MemDir) return hit;
    if (opts?.create !== true) throw new DOMException(`"${name}" is not in the library database`, "NotFoundError");
    return this.dir(name);
  }

  async getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandleLike> {
    const hit = this.children.get(name);
    if (hit instanceof MemFile || hit instanceof PictureFile) return hit;
    if (opts?.create !== true) throw new DOMException(`"${name}" is not in the library database`, "NotFoundError");
    const made = new MemFile(name, { size: 0, mtime: Date.now() }, null); // a working file (a .tmp): this session only
    this.children.set(name, made);
    return made;
  }

  async *entries(): AsyncIterableIterator<[string, DirHandleLike | FileHandleLike]> {
    for (const [name, child] of this.children) yield [name, child];
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.children.delete(name)) throw new DOMException(`"${name}" is not in the library database`, "NotFoundError");
  }

  dir(name: string): MemDir {
    const hit = this.children.get(name);
    if (hit instanceof MemDir) return hit;
    const made = new MemDir(name);
    this.children.set(name, made);
    return made;
  }

  at(path: string): MemDir {
    return path.split("/").filter((p) => p !== "").reduce<MemDir>((d, part) => d.dir(part), this);
  }
}

const bytesOf = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const b64Of = (bytes: Uint8Array): string => { let bin = ""; for (const b of bytes) bin += String.fromCharCode(b); return btoa(bin); };
const baseOf = (path: unknown, fallback: string): string => (typeof path === "string" && path !== "" ? path.slice(path.lastIndexOf("/") + 1) : fallback);
const outputOf = (record: unknown, key: string): { path?: unknown; bytes?: unknown } | null => {
  const outs = isRecord(record) && isRecord(record.outputs) ? record.outputs[key] : null;
  return isRecord(outs) ? outs : null;
};

interface Files { svg: string; epsBase64: string | null }
/** What was read of a package and the picture drawn of it; `mark`: the package as the database had it then. */
interface Reading { mark: string; files: Promise<Files> | null; drawn: Promise<Blob> | null }
/**
 * The last readings, by package id, for the next folder (2026-12-28): the list is made again after every save, and used to
 * fetch and draw the pictures of all rows it had shown once more. Only a package that changed in the database is read again.
 */
export type PackageMemory = Map<string, Reading>;
/** A picture can be large; the rows a user has looked at last are enough. */
export const PACKAGES_KEPT = 200;

/** One package's live state: what the database holds, plus what this session wrote over it. */
interface Live { row: PackageRow; record: unknown; read: Reading; memory: PackageMemory | null; jpg: MemFile | null }

const markOf = (r: PackageRow): string => `${r.updatedAt} ${r.svgBytes} ${r.epsBytes} ${r.stem}`;

function readingOf(row: PackageRow, memory: PackageMemory | null): Reading {
  const mark = markOf(row), had = memory?.get(row.id);
  return had?.mark === mark ? had : { mark, files: null, drawn: null };
}

function remember({ row: { id }, read, memory }: Live): void {
  if (memory === null || read.mark === "") return;
  memory.delete(id);
  memory.set(id, read);
  if (memory.size > PACKAGES_KEPT) memory.delete(memory.keys().next().value!);
}

function filesOf(live: Live, io: PackageIo): Promise<Files> {
  const { read } = live;
  read.files ??= io.files(live.row.id).then((f) => {
    if (f === null) read.files = null; else remember(live); // a refusal is asked about again
    return f ?? { svg: "", epsBase64: null };
  });
  return read.files;
}

/** The JPG a stock gets: drawn once, again after the SVG or the record changed. */
function pictureOf(live: Live, io: PackageIo): Promise<Blob> {
  const { read } = live;
  read.drawn ??= filesOf(live, io).then(async ({ svg }) => {
    const jpg = await io.renderJpeg(svg, live.record);
    if (jpg === null) read.drawn = null;
    return new Blob([(jpg ?? new Uint8Array()) as BlobPart], { type: "image/jpeg" });
  });
  return read.drawn;
}

/** After a write: the database gets the whole package, and the JPG is drawn again when next read. */
async function store(live: Live, io: PackageIo, patch: Partial<{ record: unknown; svg: string; epsBase64: string | null }>): Promise<void> {
  const now = { ...(await filesOf(live, io)), ...(patch.svg === undefined ? {} : { svg: patch.svg }), ...(patch.epsBase64 === undefined ? {} : { epsBase64: patch.epsBase64 }) };
  if (patch.record !== undefined) live.record = patch.record;
  live.read = { mark: "", files: Promise.resolve(now), drawn: null }; // newer than the list this folder was made of
  live.jpg?.forget();
  const { id, kind, exportDir, stem, sheet } = live.row;
  await io.save({ id, kind, exportDir, stem, record: live.record, svg: now.svg, epsBase64: now.epsBase64, sheet });
}

const parentOf = (dir: string): string => (dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "");

/** A folder says what it holds in ONE export.json: icons that lie in one folder get a folder of their own here (2026-12-25). */
function placeOf(root: MemDir, row: PackageRow): string {
  return root.at(row.exportDir).children.has("export.json") ? `${parentOf(row.exportDir)}/${row.id}/export` : row.exportDir;
}

function addPackage(root: MemDir, row: PackageRow, io: PackageIo, memory: PackageMemory | null): void {
  const live: Live = { row, record: row.record, read: readingOf(row, memory), memory, jpg: null };
  const place = placeOf(root, row), dir = root.at(place);
  const mtime = Date.parse(row.updatedAt) || 0;
  const text = () => JSON.stringify(live.record);
  dir.children.set("export.json", new MemFile("export.json", { size: text().length, mtime }, async () => new Blob([text()]),
    async (blob) => store(live, io, { record: JSON.parse(await blob.text()) as unknown })));
  const svgName = baseOf(outputOf(row.record, "svg")?.path, `${row.stem}.svg`);
  dir.children.set(svgName, new MemFile(svgName, { size: Math.max(1, row.svgBytes), mtime }, async () => new Blob([(await filesOf(live, io)).svg]),
    async (blob) => store(live, io, { svg: await blob.text() })));
  if (row.epsBytes > 0) {
    const epsName = baseOf(outputOf(row.record, "eps")?.path, `${row.stem}.eps`);
    dir.children.set(epsName, new MemFile(epsName, { size: row.epsBytes, mtime }, async () => new Blob([bytesOf((await filesOf(live, io)).epsBase64 ?? "") as BlobPart]),
      async (blob) => store(live, io, { epsBase64: b64Of(new Uint8Array(await blob.arrayBuffer())) })));
  }
  const jpg = outputOf(row.record, "jpg");
  if (jpg !== null) {
    const jpgName = baseOf(jpg.path, `${row.stem}.jpg`);
    live.jpg = new MemFile(jpgName, { size: typeof jpg.bytes === "number" && jpg.bytes > 0 ? jpg.bytes : 1, mtime }, () => pictureOf(live, io));
    dir.children.set(jpgName, live.jpg);
  }
  if (row.sheet !== null && row.sheet !== undefined && place.includes("/")) {
    root.at(parentOf(place)).children.set("sheet.json", new MemFile("sheet.json", { size: 2, mtime }, async () => new Blob([JSON.stringify(row.sheet)])));
  }
}

export const PACKAGE_ROOT_NAME = "Library database";

/** The packages as one folder the Upload tab can scan, read and write. `memory`: what an earlier one has read is not read again. */
export function createPackageRoot(rows: readonly PackageRow[], io: PackageIo, memory: PackageMemory | null = null): DirHandleLike {
  const root = new MemDir(PACKAGE_ROOT_NAME);
  for (const row of rows) addPackage(root, row, io, memory);
  return root;
}

/** How a file's content is got; null = it is not there. `wrote`: what a write does — it throws when the database refuses; without it a write stays in this session. */
export interface SourceText { read: () => Promise<string | null>; wrote?: (text: string) => Promise<void> }

/** A file whose content is asked for when it is first read (an icon's drawing, iconroot.ts). */
export function addSourceFile(root: DirHandleLike, path: string, at: { size: number; mtime: number }, { read, wrote }: SourceText): void {
  if (!(root instanceof MemDir)) return;
  const name = baseOf(path, path);
  root.at(parentOf(path)).children.set(name, new MemFile(name, { ...at }, async () => {
    const text = await read();
    if (text === null) throw new DOMException(`"${name}" is not in the library database`, "NotFoundError");
    return new Blob([text]);
  }, wrote === undefined ? null : async (blob) => wrote(await blob.text())));
}

/** An AI picture of an icon at its own path in the tree. */
export function addPictureFile(root: DirHandleLike, path: string, at: { size: number; mtime: number }, read: () => Promise<Blob | null>): void {
  if (!(root instanceof MemDir)) return;
  const name = baseOf(path, path);
  root.at(parentOf(path)).children.set(name, new PictureFile(name, { ...at }, read));
}

/** Takes a file out of the tree again. */
export function dropSourceFile(root: DirHandleLike, path: string): void {
  if (root instanceof MemDir) root.at(parentOf(path)).children.delete(baseOf(path, path));
}

/** Whether a folder handle is the database's package tree (Database mode) rather than a real folder. */
export const isPackageRoot = (root: DirHandleLike | null): boolean => root instanceof MemDir;
