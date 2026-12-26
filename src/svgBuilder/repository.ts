// repository.ts — one read-only, fingerprint-aware repository over the approved
// asset rows. SVG text and sanitised previews are cached by stable asset id and
// invalidated when a new root/scan is committed.
import { buildSvgPreview, type SvgPreview } from "../lib/svgpreview";
import { validateSvg } from "../lib/svgvalidate";
import type { BuilderIconAsset } from "../lib/svgBuilder/types";
import { nowReading } from "../lib/diskview";
import { withDirCache, type DirHandleLike } from "../lib/fs";
import { readSvgText } from "../svg/svgfiles";
import { dropSvgText, keepSvgText, keptSvgText } from "./scancache";

export interface AssetRender {
  ok: boolean; html: string; viewBox: string; ratio: number; error: string | null;
}

/** The real root behind a repository's cached one: the session's text cache is kept per real root. */
const SESSION_ROOT = new WeakMap<DirHandleLike, DirHandleLike>();

export interface AssetRepository {
  readonly dirRoot?: DirHandleLike;
  list(): readonly BuilderIconAsset[];
  byId(id: string): BuilderIconAsset | null;
  fingerprintOf(id: string): string | null;
  readSvg(id: string): Promise<string | null>;
  render(id: string): Promise<AssetRender>;
  invalidate(): void;
}

export function createAssetRepository(root: DirHandleLike, assets: readonly BuilderIconAsset[]): AssetRepository {
  const cachedRoot = withDirCache(root);
  SESSION_ROOT.set(cachedRoot, root);
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const texts = new Map<string, string>();
  const inflight = new Map<string, Promise<string | null>>();
  const previews = new Map<string, SvgPreview>();
  return {
    dirRoot: cachedRoot,
    list: () => assets,
    byId: (id) => byId.get(id) ?? null,
    fingerprintOf: (id) => byId.get(id)?.fingerprint ?? null,
    readSvg: (id) => readText(cachedRoot, byId.get(id), texts, inflight),
    render: (id) => renderAsset(cachedRoot, byId.get(id), texts, previews),
    invalidate: () => { texts.clear(); inflight.clear(); previews.clear(); for (const a of assets) dropSvgText(root, a.svgPath); },
  };
}

async function readText(
  root: DirHandleLike, asset: BuilderIconAsset | undefined,
  cache: Map<string, string>, inflight?: Map<string, Promise<string | null>>,
): Promise<string | null> {
  if (asset === undefined) return null;
  const hit = cache.get(asset.id);
  if (hit !== undefined) return hit;
  const pending = inflight?.get(asset.id);
  if (pending !== undefined) return pending;
  const task = (async () => {
    try {
      // 2026-12-01 (scan speed): a rescan makes a new repository — an icon whose file did not change is not read
      // and validated again (the scan's fingerprint says so)
      const session = SESSION_ROOT.get(root) ?? root;
      const kept = keptSvgText(session, asset.svgPath, asset.fingerprint);
      if (kept !== null) { cache.set(asset.id, kept); return kept; }
      const now = nowReading(session); // an import has the folder open through the helper (lib/diskview)
      const code = await readSvgText(now === session ? root : now, asset.svgPath);
      if (code === null || !validateSvg(code).ok) return null;
      cache.set(asset.id, code);
      keepSvgText(session, asset.svgPath, asset.fingerprint, code);
      return code;
    } finally {
      inflight?.delete(asset.id);
    }
  })();
  inflight?.set(asset.id, task);
  return task;
}

async function renderAsset(
  root: DirHandleLike, asset: BuilderIconAsset | undefined,
  texts: Map<string, string>, previews: Map<string, SvgPreview>,
): Promise<AssetRender> {
  if (asset === undefined) return failed("approved asset is no longer in this scan");
  const hit = previews.get(asset.id);
  if (hit !== undefined) return previewResult(hit);
  const code = await readText(root, asset, texts);
  if (code === null) return failed("approved SVG could not be read or validated");
  const preview = buildSvgPreview(code);
  previews.set(asset.id, preview);
  return previewResult(preview);
}

function previewResult(preview: SvgPreview): AssetRender {
  return { ok: preview.ok, html: preview.html, viewBox: preview.viewBox, ratio: preview.ratio, error: preview.error };
}

function failed(error: string): AssetRender {
  return { ok: false, html: "", viewBox: "", ratio: 1, error };
}
