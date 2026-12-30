// downloadrows.ts — what each checked Generate SVG row hands to "Download"
// (2026-12-05): the version the row SHOWS (the user's choice, else the newest —
// the same file the preview, Copy and Get data use) and the chosen AI source
// image. Also the session's last choice: the ticked types and the folder, so
// the next open starts where the last one ended (in memory only).

import type { DirHandleLike } from "../../lib/fs";
import { mainImageOf } from "../../lib/svgimgreg";
import { DOWNLOAD_KINDS, type DownloadItem, type DownloadKind } from "../../lib/svgdownload";
import { showsAiSource } from "../aivariants";
import { previewTargetOf } from "../rowmodel";
import type { SvgRow } from "../types";

export function svgDownloadItems(rows: readonly SvgRow[], checked: readonly string[]): DownloadItem[] {
  const on = new Set(checked);
  return rows.filter((r) => on.has(r.source.id)).map((r) => ({
    id: r.source.id,
    svg: previewTargetOf(r)?.svgPath ?? null,
    ai: showsAiSource(r) ? mainImageOf(r.meta, r.source.relPath) : null, // on 🗄 Database only when the database has the picture
  }));
}

export interface DownloadFolder { handle: DirHandleLike; path: string }

let kinds: readonly DownloadKind[] = DOWNLOAD_KINDS;
let folder: DownloadFolder | null = null;

export const lastDownloadKinds = (): readonly DownloadKind[] => kinds;
export const lastDownloadFolder = (): DownloadFolder | null => folder;

/** Keeps the ticked types in their fixed order. */
export function rememberDownloadKinds(next: readonly DownloadKind[]): void {
  kinds = DOWNLOAD_KINDS.filter((k) => next.includes(k));
}

export function rememberDownloadFolder(next: DownloadFolder | null): void {
  folder = next;
}

/** Tests: the first open's choice again (both types, no folder). */
export function resetDownloadChoice(): void {
  kinds = DOWNLOAD_KINDS;
  folder = null;
}
