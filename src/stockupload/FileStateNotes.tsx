// FileStateNotes.tsx — what is wrong with a package's files, said on its row and before a run (2026-12-26): a sheet that
// shows a deleted icon goes to no stock (lib/stockupload/deletedgate.ts); files older than the drawing are only a warning
// (lib/stockupload/oldfiles.ts); files that lost parts of the drawing go nowhere (lib/upload/damagedexports.ts).
import type { StockUploadPlan } from "../lib/stockupload/plan";
import type { ExportedItem } from "../lib/stockupload/types";
import { deletedWords } from "../lib/svgBuilder/losticons";
import { losesParts } from "../lib/upload/damagedexports";
import { useFileFollow } from "../library/filefollow";

export function DamagedFilesNote({ item }: { item: ExportedItem }) {
  if (!losesParts(item.record)) return null;
  return (
    <div className="svg-error stock-incomplete" data-testid={`stock-damaged-${item.id}`}
      title="An older version of the app lost lines of this drawing while exporting. The drawing itself is whole: export it again in SVG to upload (it is marked Stale there), or 🗄 Save it to DB">
      ✗ Parts of the drawing are missing in these files — export it again. It will not be uploaded
    </div>
  );
}

/** On Database: a declined icon has left this sheet. Its files are made again by themselves as soon as every cell has an icon (2026-12-28, library/filefollower.ts). */
function DeclinedOnSheetNote({ id, on }: { id: string; on: { icons: readonly string[]; waits: boolean } }) {
  const follow = useFileFollow(), why = follow.failed.get(id)?.reason, itself = !on.waits && follow.on && !follow.stopped && why === undefined, names = deletedWords(on.icons);
  return (
    <div className={itself ? "stock-old-files" : "svg-error stock-incomplete"} data-testid={`stock-declined-icon-${id}`}
      title="The icon was declined, or its approval was taken back. Open the sheet in the SVG builder and put another icon in its place, or approve the icon again; the sheet’s files are then made again by themselves">
      {on.waits ? `✗ Empty cell: ${names} left it — fill it in the SVG builder. It will not be uploaded before that`
        : itself ? `↻ Its files still show ${names} — they are made again by themselves, and not uploaded before that`
        : `✗ Its files still show ${names}, not approved any more — ${why ?? "🗄 Save it to DB again in the SVG builder"}. It will not be uploaded`}
    </div>
  );
}

export function DeletedIconNote({ item }: { item: ExportedItem }) {
  if (item.declinedOnSheet !== undefined) return <DeclinedOnSheetNote id={item.id} on={item.declinedOnSheet} />;
  if (item.iconDeclined === true) {
    return (
      <div className="svg-error stock-incomplete" data-testid={`stock-declined-icon-${item.id}`}
        title="The icon was declined in Generate SVG, or its approval was taken back, after these files were made. Approve it again, or remove the files (🗑 above the list, or Remove on this row)">
        ✗ Its icon was declined — it will not be uploaded
      </div>
    );
  }
  if (item.deletedIcons === undefined) return null;
  return (
    <div className="svg-error stock-incomplete" data-testid={`stock-deleted-icon-${item.id}`}
      title="Put another icon in its place in the SVG builder (or approve the icon again), then export the sheet or 🗄 Save it to DB again">
      ✗ Shows a deleted icon: {deletedWords(item.deletedIcons)} — it will not be uploaded
    </div>
  );
}

/** Such files are made again by themselves (2026-12-27, library/filefollow.ts); what was stopped or cannot be made says so. */
export function OldFilesNote({ item, onUpdate }: { item: ExportedItem; onUpdate: (id: string) => void }) {
  const follow = useFileFollow(), why = follow.failed.get(item.id)?.reason;
  if (item.olderThanDrawing !== true || item.deletedIcons !== undefined) return null; // that one is said first: it stops the row
  const itself = follow.on && !follow.stopped && why === undefined;
  return item.record.icons === undefined ? <OldIconNote id={item.id} itself={itself} why={why} onUpdate={onUpdate} /> : <OldSheetNote id={item.id} itself={itself} why={why} />;
}
interface OldNote { id: string; /** Nothing has to be done. */ itself: boolean; /** Why its files could not be made. */ why: string | undefined }

function OldIconNote({ id, itself, why, onUpdate }: OldNote & { onUpdate: (id: string) => void }) {
  return (
    <div className="stock-old-files" data-testid={`stock-old-files-${id}`} title="The approved drawing was changed after these files were made. They are made again from the current one by themselves, when the mouse and the keyboard are still for a moment: badges, text, name and history stay">
      {itself ? "↻ The icon was changed — its files are made again by themselves" : `⚠ Older than the icon’s drawing${why === undefined ? "" : ` — ${why}`}`}
      {!itself && <> <button type="button" className="svg-btn tiny" data-testid={`stock-old-files-update-${id}`} onClick={(e) => { e.stopPropagation(); onUpdate(id); }}>↻ Update</button></>}
    </div>
  );
}

function OldSheetNote({ id, itself, why }: OldNote) {
  return (
    <div className="stock-old-files" data-testid={`stock-old-files-${id}`}
      title="The approved drawing of an icon on it was changed after these files were made. They are made again by themselves, when the mouse and the keyboard are still for a moment; 🗄 Save to DB in the SVG builder does it at once">
      {itself ? "↻ An icon on it was changed — its files are made again by themselves" : `⚠ Older than a drawing on it — ${why ?? "🗄 Save it to DB again in the SVG builder"}`}
    </div>
  );
}

/** The run's older ones: they are sent as they are. */
export function OldFilesRunNote({ plan }: { plan: StockUploadPlan }) {
  const old = plan.selectedRows.filter((r) => r.olderThanDrawing === true), { on, stopped, failed } = useFileFollow();
  if (old.length === 0) return null;
  const soon = on && !stopped ? old.filter((r) => !failed.has(r.id)).length : 0;
  return (
    <p className="svg-warning" data-testid="stock-upload-old-files">
      ⚠ {old.length} selected row(s) have files older than the approved drawing and are sent as they are: {old.slice(0, 3).map((r) => r.stem).join(", ")}{old.length > 3 ? " …" : ""}
      {soon > 0 && <> — {soon} of them {soon === 1 ? "is" : "are"} being made again: wait a moment to send the new files</>}
    </p>
  );
}

export function SkippedDeletedNote({ plan }: { plan: StockUploadPlan }) {
  const skipped = plan.skippedDeleted ?? [];
  if (skipped.length === 0) return null;
  return (
    <p className="svg-warning" data-testid="stock-upload-skipped-deleted">
      ⚠ {skipped.length} selected row(s) show a deleted or declined icon and will not be uploaded: {skipped.slice(0, 3).map((s) => s.stem).join(", ")}{skipped.length > 3 ? " …" : ""}
    </p>
  );
}
