// svgroot.ts — the database's icons as Generate SVG lists them (2026-12-28, docs/current/sor/svg-from-database.md; user: "in
// DB mode it does not use any folder any more"). One in-memory tree for the whole session: each icon's drawing at its own
// path, its earlier ones beside it. The same tree stays, so a new listing re-reads only drawings that changed. Writing the
// current drawing (Edit, the tail cutter, an Undo) saves it in the database; a refusal throws, so nobody is told "saved".
import type { DirHandleLike } from "../lib/fs";
import { iconDrawings, iconPairs, type IconPair } from "../lib/library/iconhistory";
import { iconSvgs, listIcons, redrawIcon, type LibraryIconSummary } from "../lib/library/client";
import { newPairMeta, parsePairDoc, type PairMeta } from "../lib/pairmeta";
import { NO_COST, type SvgVersion } from "../lib/svgmodel";
import type { SvgSource } from "../svg/sources";
import { assetOfLibrary } from "../svgBuilder/librarysource";
import { loadBridgeConfig } from "../upload/configstore";
import { drawingReader, sizeOf } from "./iconroot";
import { announceLibraryChanged } from "./news";
import { addSourceFile, dropSourceFile } from "./packageroot";
import { packageRootOf } from "./packagestore";

/** What was listed: rows' sources and records by id; `stamp` changes with every change of an icon. */
export interface DatabaseIcons { sources: SvgSource[]; metas: Map<string, PairMeta>; stamp: string }

const base = (): string => loadBridgeConfig().url;
const dirOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

let root: DirHandleLike | null = null;
/** Every drawing's path → "size:time", and which paths an icon has. */
let files: ReadonlyMap<string, string> = new Map();
const pathsOf = new Map<string, string[]>();

/** The tree; empty until something was listed. */
export const databaseRoot = (): DirHandleLike => (root ??= packageRootOf([], base()));
export const databaseFiles = (): ReadonlyMap<string, string> => files;

/** Tests: as after a fresh start. */
export function resetDatabaseRoot(): void { root = null; files = new Map(); pathsOf.clear(); }

const currentOf = drawingReader(async (ids) => { const got = await iconSvgs(ids, base()); return got.ok ? got.value.svgs : {}; });
/** All earlier drawings of an icon in one answer, as JSON text. */
const earlierOf = drawingReader(async (ids) => {
  const got = await iconDrawings(ids, base());
  return got.ok ? Object.fromEntries(Object.entries(got.value.drawings).map(([id, all]) => [id, JSON.stringify(all)])) : {};
});
async function earlierDrawing(id: string, version: number): Promise<string | null> {
  const all = await earlierOf(id);
  return all === null ? null : (JSON.parse(all) as Record<string, string>)[version] ?? null;
}

async function saveDrawing(id: string, text: string): Promise<void> {
  const out = await redrawIcon({ id, svg: text, fingerprint: `${text.length}:${Date.now()}` }, base());
  if (!out.ok) throw new Error(out.reason);
  if (out.value.saved === 0) throw new Error("the database does not have this icon any more");
  announceLibraryChanged({ saved: [id], removed: [] });
}

const notCurrent = async (): Promise<void> => { throw new Error("only the version that is shown can be changed"); };

/** The record of version `n`, pointing at its drawing here. It is in the database, so it was drawn, valid and approved. */
function versionAt(pair: PairMeta | null, n: number, svgPath: string): SvgVersion {
  const own = pair?.versions.find((v) => v.version === n), now = { version: n, svgPath, status: "generated" as const, review: "approved" as const, error: null };
  if (own !== undefined) return { ...own, ...now, validation: { ...own.validation, ok: true } };
  return { ...now, prompt: "", provider: "", model: "", requestedAt: "", completedAt: null, usage: { input: null, output: null, total: null }, cost: { ...NO_COST },
    validation: { ok: true, errors: [], warnings: [], icons: 1 }, batch: null, requestId: null };
}

/** An earlier drawing's own path: it has no file of its own any more. */
const earlierPath = (path: string, n: number): string => `${path.replace(/\.svg$/i, "")} (v${n}).svg`;

function sourceOf(icon: LibraryIconSummary, pair: PairMeta | null): SvgSource {
  const asset = assetOfLibrary(icon), aiPath = asset.aiPath ?? "", name = aiPath === "" ? asset.svgName : nameOf(aiPath);
  return {
    id: icon.id, name, stem: name.replace(/\.[a-z]+$/i, ""), relPath: aiPath === "" ? icon.sourcePath : aiPath, dirPath: dirOf(icon.sourcePath),
    fingerprint: pair?.ai.fingerprint ?? "", problems: [], metaPath: asset.metaPath === "" ? `${icon.sourcePath}.json` : asset.metaPath, base: asset.base, suffix: asset.suffix,
    sourcePath: null, sourceFingerprint: null, database: true, groupId: icon.groupId ?? 0, ...(icon.group === undefined ? {} : { group: icon.group }),
  };
}

/** The icon's record: its versions that have a drawing in the database, the current one shown. No AI picture is named. */
function metaOf(icon: LibraryIconSummary, source: SvgSource, kept: { pair: PairMeta | null; earlier: readonly number[] }): PairMeta {
  const { pair, earlier } = kept, ai = { relPath: source.relPath, name: source.name, fingerprint: source.fingerprint };
  const versions = [versionAt(pair, icon.version, icon.sourcePath), ...earlier.map((n) => versionAt(pair, n, earlierPath(icon.sourcePath, n)))].sort((a, b) => a.version - b.version);
  return {
    ...(pair ?? newPairMeta({ id: icon.id, base: source.base, suffix: source.suffix, dirPath: source.dirPath, ai, source: null })),
    id: icon.id, ai, source: null, decision: "approved", review: "approved", versions, preferred: icon.version, imageVersions: [], imagePreferred: null,
  };
}

function addFiles(icon: LibraryIconSummary, earlier: readonly number[], into: Map<string, string>): void {
  const tree = databaseRoot(), id = icon.id, old = pathsOf.get(id) ?? [], now = [icon.sourcePath, ...earlier.map((n) => earlierPath(icon.sourcePath, n))];
  for (const path of old) if (!now.includes(path)) { dropSourceFile(tree, path); into.delete(path); }
  addSourceFile(tree, icon.sourcePath, sizeOf(icon.fingerprint), { read: () => currentOf(id), wrote: (text) => saveDrawing(id, text) });
  into.set(icon.sourcePath, icon.fingerprint);
  for (const n of earlier) {
    addSourceFile(tree, earlierPath(icon.sourcePath, n), { size: 1, mtime: 0 }, { read: () => earlierDrawing(id, n), wrote: notCurrent });
    into.set(earlierPath(icon.sourcePath, n), `v${n}`);
  }
  pathsOf.set(id, now);
}

function pairOf(kept: IconPair | undefined): PairMeta | null {
  if (kept === undefined || kept.pair === null) return null;
  const read = parsePairDoc(kept.pair);
  return read.ok ? read.meta : null;
}

function take(icons: readonly LibraryIconSummary[], pairs: Readonly<Record<string, IconPair>>, into: Map<string, string>): DatabaseIcons {
  const found: DatabaseIcons = { sources: [], metas: new Map(), stamp: "" }, stamps: string[] = [];
  for (const icon of icons) {
    const earlier = pairs[icon.id]?.earlier ?? [], pair = pairOf(pairs[icon.id]), source = sourceOf(icon, pair);
    found.sources.push(source);
    found.metas.set(icon.id, metaOf(icon, source, { pair, earlier }));
    addFiles(icon, earlier, into);
    stamps.push(`${icon.id} ${icon.updatedAt} ${icon.groupId ?? 0} ${earlier.join()}`);
  }
  files = into;
  found.stamp = stamps.sort().join("\n");
  return found;
}

/** The database's icons — all, or only these (one that is not answered is not there). `current`: false = a newer question was asked meanwhile, nothing is changed. */
export async function readDatabaseIcons(ids?: readonly string[], current: () => boolean = () => true): Promise<{ ok: true; found: DatabaseIcons } | { ok: false; reason: string }> {
  const [icons, pairs] = await Promise.all([listIcons(base(), ids), iconPairs(base(), ids)]);
  if (!icons.ok) return { ok: false, reason: icons.reason };
  if (!pairs.ok) return { ok: false, reason: pairs.reason };
  if (!current()) return { ok: true, found: { sources: [], metas: new Map(), stamp: "" } };
  if (ids === undefined) for (const path of files.keys()) dropSourceFile(databaseRoot(), path);
  if (ids === undefined) pathsOf.clear();
  return { ok: true, found: take(icons.value.icons, pairs.value.pairs, ids === undefined ? new Map() : new Map(files)) };
}

/** The tree with every icon in it, for an Undo pressed before Generate SVG was opened; null = the database does not answer. */
export async function listedDatabaseRoot(): Promise<DirHandleLike | null> {
  return files.size > 0 || (await readDatabaseIcons()).ok ? databaseRoot() : null;
}
