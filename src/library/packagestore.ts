// packagestore.ts — exported packages between the app and the library database
// (2026-12-18, stages 3–4 of docs/current/sor/library-db.md):
//   openPackageRoot — the database's packages as the folder the Upload tab
//     works through in Database mode (packageroot.ts); files come from the
//     database, the JPG is rendered from the SVG (packagejpeg.ts);
//   importPackages  — the packages a folder scan found are copied in: each
//     one's export record, SVG and EPS (and a sheet's sheet.json). Never a JPG.
// Nothing here throws: a helper that is down or refuses is a reason.
import { readBytesAt, readTextAt, type DirHandleLike } from "../lib/fs";
import { listPackages, packageFiles, putPackages } from "../lib/library/client";
import { isSheetItem } from "../lib/stockupload/itemstyle";
import type { ExportedItem } from "../lib/stockupload/types";
import { loadBridgeConfig } from "../upload/configstore";
import { renderPackageJpeg } from "./packagejpeg";
import { packagesSaved } from "./packagenotes";
import { createPackageRoot, type PackageIo, type PackageMemory, type PackageRow, type PackageSave } from "./packageroot";
import { withDrawnPicture } from "./sheetpicture";

/** Packages per request: SVG code and a base64 EPS each. */
export const PACKAGE_BATCH = 25;

function packageIo(base: string): PackageIo {
  return {
    files: async (id) => { const got = await packageFiles(id, base); return got.ok ? got.value.files : null; },
    renderJpeg: (svg, record) => renderPackageJpeg(svg, record),
    save: async (pkg) => (await putPackages([pkg], [], base)).ok,
  };
}

/** These packages as a folder; their files are read from the database at `base`. */
export const packageRootOf = (rows: readonly PackageRow[], base: string): DirHandleLike => createPackageRoot(rows, packageIo(base));

/** The list of the Upload tab is made again after every save: what did not change is not fetched and drawn again. */
const memory: PackageMemory = new Map();

export async function openPackageRoot(): Promise<{ ok: true; root: DirHandleLike; count: number } | { ok: false; reason: string }> {
  const base = loadBridgeConfig().url;
  const got = await listPackages(base);
  if (!got.ok) return { ok: false, reason: got.reason };
  return { ok: true, root: createPackageRoot(got.value.packages, packageIo(base), memory), count: got.value.packages.length };
}

export const b64 = (bytes: Uint8Array): string => { let bin = ""; for (const b of bytes) bin += String.fromCharCode(b); return btoa(bin); };
const parentOf = (dir: string): string | null => (dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : null);

async function sheetOf(root: DirHandleLike, item: ExportedItem): Promise<unknown> {
  const dir = isSheetItem(item) ? parentOf(item.exportDir) : null;
  if (dir === null) return null;
  try { const text = await readTextAt(root, `${dir}/sheet.json`); return text === null ? null : JSON.parse(text) as unknown; } catch { return null; }
}

/** One scanned package as the database takes it; null when it has no SVG to keep. */
async function packageOf(root: DirHandleLike, item: ExportedItem): Promise<PackageSave | null> {
  const svg = item.files.svg === null ? null : await readTextAt(root, item.files.svg.relPath).catch(() => null);
  if (svg === null || svg === "") return null;
  const eps = item.files.eps === null ? null : await readBytesAt(root, item.files.eps.relPath).catch(() => null);
  const sheet = isSheetItem(item), record = sheet ? withDrawnPicture(item.record, svg, item.stem) : item.record;
  return { id: item.id, kind: sheet ? "sheet" : "icon", exportDir: item.exportDir, stem: item.stem, record, svg,
    epsBase64: eps === null ? null : b64(eps), sheet: await sheetOf(root, item) };
}

export interface PackageImport { saved: number; skipped: number; failed: string | null }

/** Copies the scanned packages into the database, a batch at a time; `step(done)` after each batch. */
export async function importPackages(root: DirHandleLike, items: readonly ExportedItem[], step: (done: number) => void = () => undefined): Promise<PackageImport> {
  const base = loadBridgeConfig().url;
  const out: PackageImport = { saved: 0, skipped: 0, failed: null };
  for (let i = 0; i < items.length; i += PACKAGE_BATCH) {
    const read = await Promise.all(items.slice(i, i + PACKAGE_BATCH).map((item) => packageOf(root, item)));
    const batch = read.filter((p): p is PackageSave => p !== null);
    out.skipped += read.length - batch.length;
    const sent = batch.length === 0 ? null : await putPackages(batch, [], base);
    if (sent !== null && !sent.ok) { out.failed = sent.reason; return out; }
    out.saved += batch.length;
    packagesSaved(batch.map((p) => p.id));
    step(Math.min(items.length, i + PACKAGE_BATCH));
  }
  return out;
}
