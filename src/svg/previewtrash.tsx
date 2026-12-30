// previewtrash.tsx — the ONE 🗑 of a versioned preview (2026-11-17, user):
// a single can in the preview's bottom-right corner that removes the version
// THAT preview shows. It replaced the can that used to sit beside every
// version chip, and it changed nothing else — the owner is still
// versionremove, the file still moves to `.removed versions`, and Undo still
// brings the version and its record back in one step. On 🗄 Database (2026-12-30) both buttons change the database
// (databaseparts.ts), and their words name no folder.
import type { ReactNode } from "react";
import { pasteInto, type PasteSide } from "./pasteoverwrite";
import { removeVersion, type VersionKind } from "./versionremove";
import type { SvgTarget } from "./rowmodel";
import type { SvgRow } from "./types";

/**
 * The done regeneration the row shows as its AI source; null = the original.
 * The same rule as svgimgreg.mainImageOf: a pointer to no done version means
 * the original — the chips and the corner 🗑 read the ONE answer.
 */
export function mainVersionOf(meta: SvgRow["meta"]): number | null {
  const preferred = meta?.imagePreferred ?? null;
  return (meta?.imageVersions ?? []).some((v) => v.version === preferred && v.status === "done") ? preferred : null;
}

/** The SVG preview's corner 🗑 — for the version shown; none while the row shows no version. */
export function svgCorner(target: SvgTarget | null, row: SvgRow): ReactNode {
  return target !== null && target.version > 0 ? <CornerTrash row={row} kind="svg" version={target.version} /> : null;
}

/** The AI preview's corner 🗑 — for the accepted main regeneration; none while the original is main. */
export function aiCorner(row: SvgRow): ReactNode {
  const main = mainVersionOf(row.meta);
  return main !== null ? <CornerTrash row={row} kind="image" version={main} /> : null;
}

/**
 * The corner cluster of one preview (2026-11-17): the 🗑 where the preview has
 * a version to remove, left of the Paste button; Paste is always rightmost.
 */
export function Corner({ row, side, trash }: { row: SvgRow; side: PasteSide; trash?: ReactNode }) {
  return <span className="pair-thumb-corner">{trash}<PasteButton row={row} side={side} /></span>;
}

/** Paste the clipboard over this preview — SVG code or a PNG image (2026-11-17). */
function PasteButton({ row, side }: { row: SvgRow; side: PasteSide }) {
  const id = row.source.id;
  return (
    <button type="button" className="pair-thumb-paste" data-testid={`svg-paste-${side}-${id}`}
      title={`Paste the clipboard over this preview — SVG code or a PNG image; ${row.source.database === true ? "Undo brings the old one back" : "the overwritten bytes park in .removed versions (Undo brings them back)"}`}
      aria-label="Paste from the clipboard over this preview"
      onClick={(e) => { e.stopPropagation(); void pasteInto(id, side); }}
      onDoubleClick={(e) => { e.stopPropagation(); }}>📋 Paste</button>
  );
}

/** The can itself: quiet until hovered, one click removes the version this preview shows. */
function CornerTrash({ row, kind, version }: { row: SvgRow; kind: VersionKind; version: number }) {
  const id = row.source.id, name = `${kind === "svg" ? "SVG" : "AI source"} v${version}`, database = row.source.database === true;
  const what = `Remove ${name} from this ${database ? "icon" : "item and its folder"}`;
  return (
    <button type="button" className="pair-thumb-trash" data-testid={`svg-${kind === "svg" ? "ver" : "ai"}-trash-${id}`}
      title={`${what} (${database ? "" : "moved to .removed versions; "}Undo brings it back)`}
      aria-label={what}
      onClick={(e) => { e.stopPropagation(); void removeVersion(id, kind, version); }}
      onDoubleClick={(e) => { e.stopPropagation(); }}>🗑</button>
  );
}
