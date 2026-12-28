// StockRowActions.tsx — what is wrong with an exported package, and its buttons: in its row of the Upload list, and beside
// its icon in the grid (stockupload/sheet, 2026-12-26). `ids` starts the buttons' test ids: "stock", "stock-sheet".
import type { ReactNode } from "react";
import { isSheetItem } from "../lib/stockupload/itemstyle";
import { isRenamedForUpload } from "../lib/stockupload/namegate";
import type { ExportedItem } from "../lib/stockupload/types";
import { losesParts } from "../lib/upload/damagedexports";
import { libraryMode } from "../state/librarymode";
import { DamagedFilesNote, DeletedIconNote, OldFilesNote } from "./FileStateNotes";
import MissingFilesNote from "./MissingFilesNote";
import { targetOf } from "./removerows";
import type { StockRowPresentation } from "./StockUploadRow";
import EditButton from "../ui/EditButton";

/** In Database mode the packages come without their pair files: the item is found by its record (removerows.ts), so it can go. */
const canRemove = (item: ExportedItem): boolean => !!item.source || libraryMode() === "database";

function removeTitle(item: ExportedItem, uploading: boolean): string {
  if (uploading) return "An upload is running — wait, or cancel it first";
  if (!canRemove(item)) return "No pair file for this export under the opened folder — open the folder that holds the sources";
  return "Remove from this list: declines the source item in Generate SVG, so it also leaves SVG to upload (Undo brings it back)";
}

/** Where it is made: a sheet in the SVG builder, an icon in Generate SVG, under the id its folder gives it. */
function EditItem({ item, testid }: { item: ExportedItem; testid: string }) {
  const sheet = isSheetItem(item);
  return <EditButton testid={testid} to={sheet ? "svgBuilder" : "generateSvg"} name={item.stem} ids={sheet ? [item.id] : [targetOf(item).id, item.id]} />;
}

/** `first`: the buttons only one of the two places has. */
export function StockRowButtons({ item, a, ids = "stock", first }: { item: ExportedItem; a: StockRowPresentation; ids?: string; first: ReactNode }) {
  return (
    <div className="svg-file-actions">
      {first}
      <EditItem item={item} testid={`${ids}-edit-${item.id}`} />
      {libraryMode() !== "database" && <button type="button" className="svg-btn tiny" data-testid={`${ids}-location-${item.id}`}
        title="Copy export folder path"
        onClick={(e) => { e.stopPropagation(); a.openLocation(item.id); }}>
        Location
      </button>}
      <button type="button" className="svg-btn tiny danger" data-testid={`${ids}-remove-${item.id}`}
        disabled={a.uploading || !canRemove(item)} title={removeTitle(item, a.uploading)}
        onClick={(e) => { e.stopPropagation(); a.removeItems([item.id]); }}>
        Remove
      </button>
    </div>
  );
}

export function StockRowNotes({ item, a }: { item: ExportedItem; a: StockRowPresentation }) {
  return (
    <>
      {!isRenamedForUpload(item) && (
        <div className="svg-warning" data-testid={`stock-not-renamed-${item.id}`}
          title="A stock site must get the upload file name, never the working name. Use ✎ Rename for upload (or ✎ File name on this row)">
          ⚠ Not renamed for upload — it will not be uploaded
        </div>
      )}
      <DeletedIconNote item={item} />
      <DamagedFilesNote item={item} />
      <OldFilesNote item={item} onUpdate={a.updateFiles} />
      <MissingFilesNote item={item} wanted={a.wanted} rowBadges={a.rowBadges} />
    </>
  );
}

/** Why no stock gets it, in a few words; null when it can go. The notes above say it at length. */
export function stoppedWhy(item: ExportedItem): string | null {
  if (item.declinedOnSheet?.waits === true) return "A cell of it is empty — it will not be uploaded";
  if (item.declinedOnSheet !== undefined) return "Its files still show a declined icon — it will not be uploaded";
  if (item.iconDeclined === true) return "Its icon was declined — it will not be uploaded";
  if (item.deletedIcons !== undefined) return "Shows a deleted icon — it will not be uploaded";
  if (losesParts(item.record)) return "Parts of the drawing are missing — it will not be uploaded";
  return isRenamedForUpload(item) ? null : "Not renamed for upload — it will not be uploaded";
}
