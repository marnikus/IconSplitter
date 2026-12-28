// UploadRowActions.tsx — the state and the buttons of one row of SVG to upload: in the row's own cells, and beside an icon
// of the grid (upload/sheet, 2026-12-26). `ids` starts their test ids: "upload" in the list, "upload-sheet" in the grid.
import type { MouseEvent, ReactNode } from "react";
import { stemOf } from "../lib/upload/export";
import EditButton from "../ui/EditButton";
import { onlyDatabase } from "./onlydatabase";
import type { UploadJobStatus, UploadRow } from "./types";
import type { UploadRowPresentation } from "./UploadRow";

export interface UploadRowButtonsProps {
  row: UploadRow;
  a: UploadRowPresentation;
  /** Opens the file-name field, which only the list's row has. */
  onToggleRename?: () => void;
  ids?: string;
  /** The buttons only the grid has. */
  first?: ReactNode;
}

/** Edit / Metadata / File name / Settings / Location / Export / Remove — the row's own actions. */
export function UploadRowButtons({ row, a, onToggleRename, ids = "upload", first }: UploadRowButtonsProps) {
  const id = row.source.id;
  const click = (fn: () => void) => (e: MouseEvent) => { e.stopPropagation(); fn(); };
  return (
    <div className="svg-file-actions">
      {first}
      <EditButton testid={`${ids}-edit-${id}`} to="generateSvg" ids={[id]} name={stemOf(row.source.svgName)} />
      <button type="button" className="svg-btn tiny" data-testid={`${ids}-meta-${id}`}
        onClick={click(() => a.requestMetadata([id]))}>Metadata</button>
      {onToggleRename && (
        <button type="button" className="svg-btn tiny" data-testid={`${ids}-rename-btn-${id}`}
          title="Edit exported upload file name (stored in export.json only, never in metadata)"
          onClick={click(onToggleRename)}>✎ File name</button>
      )}
      <button type="button" className="svg-btn tiny" data-testid={`${ids}-settings-btn-${id}`}
        onClick={click(() => a.openSettings(id))}>Settings</button>
      {!onlyDatabase() && <button type="button" className="svg-btn tiny" data-testid={`${ids}-location-${id}`}
        title={row.record === null
          ? "Copy the export folder path — the folder is created at the first export"
          : "Copy the export folder path (the browser cannot open Explorer for you)"}
        onClick={click(() => a.openLocation(id))}>Location</button>}
      <button type="button" className="svg-btn tiny primary" data-testid={`${ids}-export-${id}`}
        onClick={click(() => a.exportRow(id))}>Export</button>
      <button type="button" className="svg-btn tiny danger" data-testid={`${ids}-remove-${id}`} disabled={row.running !== null}
        title={row.running !== null ? "Exporting or getting metadata — wait, or cancel the run first"
          : "Remove from this list: declines the item in Generate SVG (Undo brings it back)"}
        onClick={click(() => a.removeRows([id]))}>Remove</button>
    </div>
  );
}

export function StatusBadge({ status }: { status: UploadJobStatus }) {
  return <span className={`svg-badge ${badgeClass(status)}`}>{label(status)}</span>;
}

/** "processed" → "Processed"; stage names pass through the same label rule. */
function label(value: string): string {
  return value.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

/** The badge colour class per status (the .up-* CSS carries the colours). */
export function badgeClass(status: UploadJobStatus): string {
  if (status === "processed") return "processed";
  if (status === "partial" || status === "stale" || status === "interrupted") return "partial";
  if (status === "failed" || status === "cancelled") return "failed";
  if (status === "discovered") return "pending";
  return "generating";
}
