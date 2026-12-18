// librarysource.ts — the SVG builder's library FROM the database (2026-12-18,
// stage 2 of docs/current/sor/library-db.md). In Database mode the builder does
// not scan a folder: the icon list, each icon's usage and similarity index come
// from the helper's database in a few requests, and SVG code is fetched from it
// when a picture needs it. The shapes below are the ones a folder scan gives
// (`BuilderDiscovery`, `AssetRepository`), so everything downstream — the
// library list, the stage, the pictures, the counts — works unchanged.
// Validated on read (RULE 13): a row with no usable asset document is rebuilt
// from its own columns; an index or SVG that does not parse is simply absent.
import { isRecord } from "../lib/isrecord";
import { parseIndexRecord, type IconIndexRecord } from "../lib/iconIndex/record";
import type { LibraryIconSummary } from "../lib/library/client";
import type { BuilderIconAsset } from "../lib/svgBuilder/types";
import type { UsageRecord } from "../lib/svgBuilder/usage";
import { buildSvgPreview, type SvgPreview } from "../lib/svgpreview";
import { validateSvg } from "../lib/svgvalidate";
import type { BuilderDiscovery } from "./discovery";
import type { AssetRender, AssetRepository } from "./repository";

const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** The row's own columns as an icon — what is left when no asset document was kept. */
function assetFromColumns(row: LibraryIconSummary): BuilderIconAsset {
  return {
    id: row.id, base: row.name, suffix: "", label: row.label, category: row.category, tags: row.tags, svgPath: row.sourcePath,
    svgName: nameOf(row.sourcePath), version: row.version, fingerprint: row.fingerprint, metaPath: "", approved: true,
    ...(row.title === "" ? {} : { title: row.title }), ...(row.description === "" ? {} : { description: row.description }), keywords: row.tags,
  };
}

/** The icon as it was imported; a missing, foreign or malformed asset document falls back to the row's columns. */
export function assetOfLibrary(row: LibraryIconSummary): BuilderIconAsset {
  const a = row.asset;
  const usable = isRecord(a) && a.id === row.id && typeof a.label === "string" && typeof a.svgPath === "string" && typeof a.svgName === "string"
    && typeof a.fingerprint === "string" && Array.isArray(a.tags);
  return usable ? { ...(a as unknown as BuilderIconAsset), approved: true } : assetFromColumns(row);
}

/** The builder's usage record of an icon (how often, when last, newest first); null when it was never exported. */
export function usageOfLibrary(row: LibraryIconSummary): UsageRecord | null {
  const usage = Array.isArray(row.usage) ? row.usage : [];
  if (usage.length === 0) return null;
  const history = [...usage].sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0)).map((u) => ({ at: u.at, artboard: u.artboardId }));
  return { v: 1, id: row.id, svgPath: assetOfLibrary(row).svgPath, used: history.length, last: history[0].at, history };
}

function indexOf(raw: unknown, id: string): IconIndexRecord | null {
  try { const record = parseIndexRecord(raw); return record !== null && record.id === id ? record : null; } catch { return null; }
}

/** The database's icons as what a folder scan would have found. */
export function discoveryFromLibrary(rows: readonly LibraryIconSummary[], indexes: Readonly<Record<string, unknown>>): BuilderDiscovery {
  const assets = rows.map(assetOfLibrary);
  const usage = new Map<string, UsageRecord>();
  const index = new Map<string, IconIndexRecord>();
  for (const row of rows) {
    const used = usageOfLibrary(row);
    if (used !== null) usage.set(row.id, used);
    const record = indexes[row.id] === undefined ? null : indexOf(indexes[row.id], row.id);
    if (record !== null) index.set(row.id, record);
  }
  return {
    assets, rows: [], excluded: [], corruptFiles: [], unreadable: [], index, usage, withMetadata: rows.filter((r) => r.exported || r.title !== "").length,
    audit: { files: rows.length, svgFiles: rows.length, sidecars: rows.length, pairs: rows.length, rows: rows.length, excluded: 0, unreadable: 0 },
  };
}

export type FetchSvgs = (ids: readonly string[]) => Promise<Readonly<Record<string, string>>>;

const failed = (error: string): AssetRender => ({ ok: false, html: "", viewBox: "", ratio: 1, error });
const shown = (p: SvgPreview): AssetRender => ({ ok: p.ok, html: p.html, viewBox: p.viewBox, ratio: p.ratio, error: p.error });

/** The code when it is a valid SVG; null otherwise — a check that cannot run never leaves a read waiting. */
function usableSvg(code: unknown): string | null {
  try { return typeof code === "string" && validateSvg(code).ok ? code : null; } catch { return null; }
}

/** Every id asked for in one tick goes out as ONE request; an answer is kept for the session. */
function batchedReader(fetchSvgs: FetchSvgs): (id: string) => Promise<string | null> {
  const kept = new Map<string, Promise<string | null>>();
  let waiting: Array<{ id: string; done: (text: string | null) => void }> = [];
  const flush = () => {
    const batch = waiting;
    waiting = [];
    void fetchSvgs(batch.map((w) => w.id)).catch(() => ({} as Record<string, string>)).then((svgs) => {
      for (const w of batch) w.done(usableSvg(svgs[w.id]));
    });
  };
  return (id) => {
    const hit = kept.get(id);
    if (hit !== undefined) return hit;
    const read = new Promise<string | null>((done) => { if (waiting.length === 0) queueMicrotask(flush); waiting.push({ id, done }); });
    kept.set(id, read);
    return read;
  };
}

/** A repository over the database's icons — the same reads a folder repository answers, with no folder. */
export function createLibraryRepository(assets: readonly BuilderIconAsset[], fetchSvgs: FetchSvgs): AssetRepository {
  const byId = new Map(assets.map((a) => [a.id, a]));
  let read = batchedReader(fetchSvgs);
  const previews = new Map<string, SvgPreview>();
  const readSvg = (id: string): Promise<string | null> => (byId.has(id) ? read(id) : Promise.resolve(null));
  return {
    list: () => assets,
    byId: (id) => byId.get(id) ?? null,
    fingerprintOf: (id) => byId.get(id)?.fingerprint ?? null,
    readSvg,
    render: async (id) => {
      const hit = previews.get(id);
      if (hit !== undefined) return shown(hit);
      const code = await readSvg(id);
      if (code === null) return failed("this icon's SVG could not be read from the database");
      const preview = buildSvgPreview(code);
      previews.set(id, preview);
      return shown(preview);
    },
    invalidate: () => { read = batchedReader(fetchSvgs); previews.clear(); },
  };
}

/** Since `sent` (id → the object last sent): the new or replaced items, and the ids that are gone. */
export function listDiff<T extends { id: string }>(sent: ReadonlyMap<string, T>, now: readonly T[]): { changed: T[]; removed: string[] } {
  const ids = new Set(now.map((x) => x.id));
  return { changed: now.filter((x) => sent.get(x.id) !== x), removed: [...sent.keys()].filter((id) => !ids.has(id)) };
}
