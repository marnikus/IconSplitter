// svgroot.ts — the database's icons as Generate SVG lists them (2026-12-28, docs/current/sor/svg-from-database.md; user: "in
// DB mode it does not use any folder any more"). One in-memory tree for the whole session: each icon's drawing at its own
// path, its earlier ones beside it, and the AI pictures the database has at their own paths (2026-12-30,
// library-db-icon-files.md). The same tree stays, so a new listing re-reads only drawings that changed. Writing the
// current drawing (Edit, the tail cutter, an Undo) saves it in the database; a refusal throws, so nobody is told "saved".
import type { DirHandleLike } from "../lib/fs";
import { iconDrawings, iconPairs, iconPicture, type IconPair } from "../lib/library/iconhistory";
import { iconSvgs, listIcons, redrawIcon, type LibraryIconSummary } from "../lib/library/client";
import { newPairMeta, parsePairDoc, type PairMeta } from "../lib/pairmeta";
import { NO_COST, type SvgVersion } from "../lib/svgmodel";
import { baseRowId, STYLE_ID_SEP } from "../lib/svgstyles";
import type { SvgSource } from "../svg/sources";
import { assetOfLibrary } from "../svgBuilder/librarysource";
import { loadBridgeConfig } from "../upload/configstore";
import { drawingReader, sizeOf } from "./iconroot";
import { announceLibraryChanged } from "./news";
import { addPictureFile, addSourceFile, dropSourceFile } from "./packageroot";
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
/** The AI pictures of each icon (`Pictures`). */
const picturesKept = new Map<string, Pictures>();

/** The tree; empty until something was listed. */
export const databaseRoot = (): DirHandleLike => (root ??= packageRootOf([], base()));
export const databaseFiles = (): ReadonlyMap<string, string> => files;

/** Tests: as after a fresh start. */
export function resetDatabaseRoot(): void { root = null; files = new Map(); pathsOf.clear(); picturesKept.clear(); }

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

/** An AI picture as the database keeps it; null = it does not have it (any more). */
async function pictureOf(id: string, path: string): Promise<Blob | null> {
  const got = await iconPicture(id, path, base());
  return got.ok ? got.value : null;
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

/** A style icon's picture that its record does not name is the base icon's (tools/bridge/library/basepicture.mjs). */
function basePathOf(id: string, pair: PairMeta | null, pictures: Pictures): { basePath?: string } {
  if (pair === null || !id.includes(STYLE_ID_SEP)) return {};
  const named = new Set([pair.ai.relPath, pair.source?.relPath ?? "", ...pair.imageVersions.map((v) => v.file)].map(plain));
  const other = [...pictures.keys()].find((path) => !named.has(path));
  return other === undefined ? {} : { basePath: other };
}

function sourceOf(icon: LibraryIconSummary, pair: PairMeta | null, pictures: Pictures): SvgSource {
  const asset = assetOfLibrary(icon), aiPath = asset.aiPath ?? "", name = aiPath === "" ? asset.svgName : nameOf(aiPath);
  return {
    id: icon.id, name, stem: name.replace(/\.[a-z]+$/i, ""), relPath: aiPath === "" ? icon.sourcePath : aiPath, dirPath: dirOf(icon.sourcePath),
    fingerprint: pair?.ai.fingerprint ?? "", problems: [], metaPath: asset.metaPath === "" ? `${icon.sourcePath}.json` : asset.metaPath, base: asset.base, suffix: asset.suffix,
    sourcePath: null, sourceFingerprint: null, database: true, groupId: icon.groupId ?? 0, ...(icon.group === undefined ? {} : { group: icon.group }), ...basePathOf(icon.id, pair, pictures),
  };
}

/**
 * The paths of an icon's AI pictures from the app's dated folder on (`2026-11/2026-11-09/…`): a record may name a picture with
 * other folders in front of it (`Picked/_split_output/2026-11/…`), the row without them. That path → the path the database keeps.
 */
type Pictures = ReadonlyMap<string, string>;
const OUTPUT = "_split_output/", DATED = /(?:^|\/)(\d{4}-\d\d\/\d{4}-\d\d-\d\d\/.+)$/;
const plain = (path: string): string => DATED.exec(path)?.[1] ?? (path.startsWith(OUTPUT) ? path.slice(OUTPUT.length) : path);
const picturesIn = (kept: IconPair | undefined): Pictures => new Map((kept?.pictures ?? []).map((path) => [plain(path), path]));

/** What the database kept of an icon beside its line: its record, the numbers of its other drawings, its AI pictures. */
interface Kept { pair: PairMeta | null; earlier: readonly number[]; pictures: Pictures }

/** The chosen regenerated picture, when the database has it; else the original is the AI source. */
const preferredKept = (versions: PairMeta["imageVersions"], preferred: number | null): number | null =>
  versions.some((v) => v.status === "done" && v.version === preferred) ? preferred : null;

/** The AI pictures of the record that the database has: the AI source, the original, each regenerated one. An empty `ai.relPath`: it has none. */
function picturesOf(pair: PairMeta | null, source: SvgSource, pictures: Pictures): Pick<PairMeta, "ai" | "source" | "imageVersions" | "imagePreferred"> {
  const has = (path: string): boolean => pictures.has(plain(path));
  const ai = { relPath: has(source.relPath) ? source.relPath : "", name: source.name, fingerprint: source.fingerprint };
  const imageVersions = (pair?.imageVersions ?? []).filter((v) => v.status !== "done" || has(v.file));
  const sheet = pair?.source ?? null;
  return { ai, source: sheet !== null && has(sheet.relPath) ? sheet : null, imageVersions, imagePreferred: preferredKept(imageVersions, pair?.imagePreferred ?? null) };
}

/** The icon's record: its versions that have a drawing in the database, the current one shown, and the AI pictures it has. */
function metaOf(icon: LibraryIconSummary, source: SvgSource, kept: Kept): PairMeta {
  const { pair, earlier } = kept, images = picturesOf(pair, source, kept.pictures);
  const versions = [versionAt(pair, icon.version, icon.sourcePath), ...earlier.map((n) => versionAt(pair, n, earlierPath(icon.sourcePath, n)))].sort((a, b) => a.version - b.version);
  return {
    ...(pair ?? newPairMeta({ id: icon.id, base: source.base, suffix: source.suffix, dirPath: source.dirPath, ai: images.ai, source: null })),
    id: icon.id, decision: "approved", review: "approved", versions, preferred: icon.version, ...images,
  };
}

/** Every path a row or a record may name this picture by. */
export const picturePaths = (kept: string): string[] => { const path = plain(kept); return [...new Set([path, `${OUTPUT}${path}`, kept])]; };

/** The first of these icons that has the picture a row names `path`, and the path the database keeps it under. */
export function keptPicture(ids: readonly string[], path: string): { id: string; path: string } | null {
  for (const id of path === "" ? [] : ids) {
    const kept = picturesKept.get(id)?.get(plain(path));
    if (kept !== undefined) return { id, path: kept };
  }
  return null;
}

/** An icon and its styles may have one picture: it leaves the tree with the last of them. */
const alsoIn = (id: string, path: string): boolean => {
  const family = baseRowId(id);
  for (const [other, paths] of pathsOf) if (other !== id && baseRowId(other) === family && paths.includes(path)) return true;
  return false;
};

function addPictures(id: string, pictures: Pictures, into: Map<string, string>): void {
  picturesKept.set(id, pictures);
  for (const kept of pictures.values()) {
    for (const at of picturePaths(kept)) {
      addPictureFile(databaseRoot(), at, { size: 1, mtime: 0 }, () => pictureOf(id, kept));
      into.set(at, "picture");
    }
  }
}

function addFiles(icon: LibraryIconSummary, kept: Pick<Kept, "earlier" | "pictures">, into: Map<string, string>): void {
  const { earlier, pictures } = kept, tree = databaseRoot(), id = icon.id, old = pathsOf.get(id) ?? [];
  const now = [icon.sourcePath, ...earlier.map((n) => earlierPath(icon.sourcePath, n)), ...[...pictures.values()].flatMap(picturePaths)];
  for (const path of old) if (!now.includes(path) && !alsoIn(id, path)) { dropSourceFile(tree, path); into.delete(path); }
  addSourceFile(tree, icon.sourcePath, sizeOf(icon.fingerprint), { read: () => currentOf(id), wrote: (text) => saveDrawing(id, text) });
  into.set(icon.sourcePath, icon.fingerprint);
  for (const n of earlier) {
    addSourceFile(tree, earlierPath(icon.sourcePath, n), { size: 1, mtime: 0 }, { read: () => earlierDrawing(id, n), wrote: notCurrent });
    into.set(earlierPath(icon.sourcePath, n), `v${n}`);
  }
  addPictures(id, pictures, into);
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
    const earlier = pairs[icon.id]?.earlier ?? [], pictures = picturesIn(pairs[icon.id]), pair = pairOf(pairs[icon.id]), source = sourceOf(icon, pair, pictures);
    found.sources.push(source);
    found.metas.set(icon.id, metaOf(icon, source, { pair, earlier, pictures }));
    addFiles(icon, { earlier, pictures }, into);
    stamps.push(`${icon.id} pictures ${pair?.imagePreferred ?? "original"} ${[...pictures.keys()].sort().join()}`);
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
  if (ids === undefined) { pathsOf.clear(); picturesKept.clear(); }
  return { ok: true, found: take(icons.value.icons, pairs.value.pairs, ids === undefined ? new Map() : new Map(files)) };
}

/** The tree with every icon in it, for an Undo pressed before Generate SVG was opened; null = the database does not answer. */
export async function listedDatabaseRoot(): Promise<DirHandleLike | null> {
  return files.size > 0 || (await readDatabaseIcons()).ok ? databaseRoot() : null;
}
