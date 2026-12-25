// transferpayload.ts — reads (or draws, or packs) the bytes one planned task sends.
//
// A JPG the package does not have is drawn from its SVG here (2026-12-25, user: "you are able to create this JPG … with
// metadata in, than upload it, than delete it"): in the size and with the accepted metadata an export would give it
// (library/packagejpeg.ts). It lives in memory until it is sent; no file is written, so none has to be deleted.

import { readBytesAt, readTextAt, type DirHandleLike } from "../lib/fs";
import { prepareMetadataCopy } from "../lib/stockupload/sendmeta";
import type { PlannedTransfer } from "../lib/stockupload/plan";
import type { ExportedItem } from "../lib/stockupload/types";
import { buildRepresentationZip } from "../lib/stockupload/zippack";
import { renderPackageJpeg } from "../library/packagejpeg";
import { withDrawnPicture } from "../library/sheetpicture";

export type TransferPayload = { ok: true; bytes: Uint8Array } | { ok: false; reason: string };

async function drawJpeg(root: DirHandleLike, item: ExportedItem, svgPath: string): Promise<Uint8Array | null> {
  const svg = await readTextAt(root, svgPath);
  return svg === null ? null : renderPackageJpeg(svg, withDrawnPicture(item.record, svg, item.stem));
}

/** One file of the plan, from the folder or drawn; null when it cannot be had. */
export async function readTask(root: DirHandleLike, item: ExportedItem | undefined, task: PlannedTransfer): Promise<Uint8Array | null> {
  if (task.relPath !== null) return readBytesAt(root, task.relPath);
  return task.drawnFrom === undefined || item === undefined ? null : drawJpeg(root, item, task.drawnFrom);
}

const failure = (task: PlannedTransfer): string => `${task.fileName} could not be ${task.drawnFrom === undefined ? "read" : "made from its SVG"}`;

/** The file's own bytes, a drawn JPG, a fresh representation ZIP, or a metadata-combined copy. */
export async function resolveTransferBytes(
  root: DirHandleLike, item: ExportedItem, task: PlannedTransfer, combine: boolean,
): Promise<TransferPayload> {
  let bytes: Uint8Array | null;
  if (task.format === "zip" && task.relPath === null) {
    const packed = await buildRepresentationZip(root, item);
    if (!packed.ok) return packed;
    bytes = packed.bytes;
  } else {
    bytes = await readTask(root, item, task);
  }
  if (!bytes?.byteLength) return { ok: false, reason: failure(task) };
  if (!combine) return { ok: true, bytes };
  try { return { ok: true, bytes: await prepareMetadataCopy(item, task.fileName, bytes) }; }
  catch (err) { return { ok: false, reason: (err as Error).message || "Could not prepare upload metadata" }; }
}
