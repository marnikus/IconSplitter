// historypreview.ts — the picture of an uploaded file, read from the folder (or
// the library database) that is open now. The history itself holds no images.
// Order: the file itself when it is an image, else the JPEG, PNG or SVG of the
// same name beside it — an EPS cannot be shown by a browser.
//
// Where to look (2026-12-23): a run saved WITH its folder path is found only
// below that exact path, also through a parent folder or one of several open
// folders. A run saved WITHOUT one (several folders were open together, or
// Database mode: such a root has no path) is found by its relative path.

import { membersOf } from "../lib/combinedroot";
import { probePath, tryGetFile, type DirHandleLike, type FileHandleLike } from "../lib/fs";
import { boundRootPathInfo } from "../lib/knownroots";
import { normalizeRootPath } from "../lib/rootpath";
import { readSvgViewBox } from "../lib/svgpreview";
import { fullStockFilePath, type StockUploadBatch, type StockUploadHistoryFile } from "../lib/stockupload/batchhistory";

const MIME: Readonly<Record<string, string>> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", svg: "image/svg+xml" };

interface Place { root: DirHandleLike; relPath: string }
interface Picture { handle: FileHandleLike; mime: string }

const extOf = (name: string): string => name.slice(name.lastIndexOf(".") + 1).toLowerCase();

/** Where the uploaded file may lie in what is open now. */
function placesOf(root: DirHandleLike, batch: StockUploadBatch, relPath: string): Place[] {
  if (batch.rootPath === "") return [{ root, relPath }];
  const full = fullStockFilePath(batch.rootPath, relPath);
  if (full === null) return [];
  return membersOf(root).flatMap((member) => {
    const path = boundRootPathInfo(member).path;
    const top = path === "" ? null : `${normalizeRootPath(path)}\\`;
    return top !== null && full.startsWith(top) ? [{ root: member, relPath: full.slice(top.length).replace(/\\/g, "/") }] : [];
  });
}

/** The file itself, or the picture of the same name in its folder; JPEG before PNG before SVG. */
async function pictureAt({ root, relPath }: Place): Promise<Picture | null> {
  const at = relPath.lastIndexOf("/");
  const name = relPath.slice(at + 1);
  const dir = at < 0 ? root : await probePath(root, relPath.slice(0, at));
  if (dir === null) return null;
  const own = extOf(name) in MIME ? await tryGetFile(dir, name) : null;
  if (own !== null) return { handle: own, mime: MIME[extOf(name)] };
  const stem = name.slice(0, name.lastIndexOf(".") + 1).toLowerCase();
  const beside = new Map<string, FileHandleLike>();
  for await (const [other, handle] of dir.entries()) if (handle.kind === "file") beside.set(other.toLowerCase(), handle);
  const ext = Object.keys(MIME).find((e) => beside.has(stem + e));
  return ext === undefined ? null : { handle: beside.get(stem + ext)!, mime: MIME[ext] };
}

/** The longer side a shown SVG gets, px: it is sharp at any size, and one without a size opens an empty popup. */
const SVG_SIDE = 1600;

function sizedSvg(code: string): string {
  const doc = new DOMParser().parseFromString(code, "image/svg+xml");
  const top = doc.documentElement;
  const box = top.localName === "svg" ? readSvgViewBox(top) : null;
  if (box === null) return code;
  top.setAttribute("viewBox", box.viewBox);
  top.setAttribute("width", String(Math.round(SVG_SIDE * Math.min(1, box.ratio))));
  top.setAttribute("height", String(Math.round(SVG_SIDE / Math.max(1, box.ratio))));
  return new XMLSerializer().serializeToString(doc);
}

async function imageOf({ handle, mime }: Picture): Promise<Blob> {
  const file = await handle.getFile(); // its content, not the File: a library-database file is fetched only when read
  return new Blob([mime === MIME.svg ? sizedSvg(await file.text()) : await file.arrayBuffer()], { type: mime });
}

/** An object URL for the caller to revoke; null when nothing that is open now has the picture. */
export async function loadHistoryPreviewUrl(
  root: DirHandleLike | null, batch: StockUploadBatch, file: StockUploadHistoryFile,
): Promise<string | null> {
  if (root === null || file.relPath === null) return null;
  try {
    for (const place of placesOf(root, batch, file.relPath)) {
      const picture = await pictureAt(place);
      if (picture !== null) return URL.createObjectURL(await imageOf(picture));
    }
  } catch { /* the folder's permission is gone, or the file was just removed */ }
  return null;
}
