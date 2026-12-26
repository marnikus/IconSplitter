// indexstore.ts — reads and writes the per-icon `<svg>.index.json` files beside
// the approved SVGs. A missing, corrupt or foreign file simply means "not indexed".
import { ensureDirPath, readsAtOnce, readTextAt, writeFileOverwrite, type DirHandleLike, type WalkHandles } from "../../lib/fs";
import { cachedJson } from "../scancache";
import { indexPathOf, parseIndexRecord, serializeIndexRecord, type IconIndexRecord } from "../../lib/iconIndex/record";
import type { BuilderIconAsset } from "../../lib/svgBuilder/types";

const READ_BATCH = 24;

/** `walk` (2026-12-01): the scan's handles — an icon without an index file costs nothing, an unchanged one is not read again. */
export async function readIconIndex(root: DirHandleLike, assets: readonly BuilderIconAsset[], walk?: WalkHandles, tick?: (n: number) => void): Promise<Map<string, IconIndexRecord>> {
  const out = new Map<string, IconIndexRecord>();
  const size = readsAtOnce(root, READ_BATCH);
  for (let i = 0; i < assets.length; i += size) {
    const batch = assets.slice(i, i + size);
    const records = await Promise.all(batch.map((a) => (walk === undefined ? readOne(root, a) : readWalked(root, a, walk))));
    records.forEach((r, k) => { if (r !== null) out.set(batch[k].id, r); });
    tick?.(batch.length);
  }
  return out;
}

/** Parsed records by the raw JSON they came from: an unchanged file gives the same record object (no re-decoding of its vectors). */
const parsed = new WeakMap<object, IconIndexRecord | null>();

async function readWalked(root: DirHandleLike, asset: BuilderIconAsset, walk: WalkHandles): Promise<IconIndexRecord | null> {
  const path = indexPathOf(asset.svgPath);
  const handle = walk.files.get(path);
  if (handle === undefined) return null;
  const raw = await cachedJson(root, path, handle);
  if (typeof raw !== "object" || raw === null) return null;
  let record = parsed.get(raw);
  if (record === undefined) { try { record = parseIndexRecord(raw); } catch { record = null; } parsed.set(raw, record); }
  return record !== null && record.id === asset.id ? record : null;
}

async function readOne(root: DirHandleLike, asset: BuilderIconAsset): Promise<IconIndexRecord | null> {
  try {
    const text = await readTextAt(root, indexPathOf(asset.svgPath));
    const record = text === null ? null : parseIndexRecord(JSON.parse(text));
    return record !== null && record.id === asset.id ? record : null;
  } catch {
    return null;
  }
}

/** App-owned index data: (re)written in place beside its SVG (RULE 23 output rule does not apply). */
export async function writeIconIndex(root: DirHandleLike, record: IconIndexRecord): Promise<void> {
  const path = indexPathOf(record.svgPath);
  const cut = path.lastIndexOf("/");
  const dir = await ensureDirPath(root, cut < 0 ? "" : path.slice(0, cut));
  await writeFileOverwrite(dir, path.slice(cut + 1), new Blob([serializeIndexRecord(record)], { type: "application/json" }));
}
