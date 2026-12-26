// StockUploadRow.tsx — one exported item row: preview, stem + export/ path +
// general row badges, formats, metadata summary, and actions.

import { memo, useState } from "react";
import type { DirHandleLike } from "../lib/fs";
import { selectIntent, type SelectIntent } from "../lib/reviewselect";
import type { ExportedItem } from "../lib/stockupload/types";
import type { PreviewBackground } from "../lib/svgbackground";
import type { IconMetadata } from "../lib/upload/meta";
import type { RowBadgeState } from "../lib/upload/rowbadge";
import { useRowBinding, type RegisterCheckedRow } from "../ui/checkedrows";
import { useRowShown } from "../ui/rowwindow";
import { isRowGestureClick } from "../ui/rowgesture";
import UploadNameField from "../ui/UploadNameField";
import UploadRowBadges from "../upload/UploadRowBadges";
import DeclinedBadge from "./DeclinedBadge";
import { DamagedFilesNote, DeletedIconNote, OldFilesNote } from "./FileStateNotes";
import MissingFilesNote, { type WantedFiles } from "./MissingFilesNote";
import StockUploadMetaFields from "./StockUploadMetaFields";
import StockUploadPreview from "./StockUploadPreview";
import { itemWorkName } from "./renameops";
import { isRenamedForUpload } from "../lib/stockupload/namegate";
import type { StockMetaDraft } from "./rowlist";
import LazyPreview from "../ui/LazyPreview";

export interface StockRowPresentation {
  thumb: number;
  bg: PreviewBackground;
  rootToken: number;
  rootRef: { current: DirHandleLike | null };
  rowBadges: RowBadgeState;
  /** The stocks the app sends to and the files each wants: a row that misses one says so. */
  wanted: readonly WantedFiles[];
  toggleCheck: (id: string) => void;
  selectRow: (id: string, intent: SelectIntent) => void;
  openLocation: (id: string) => void;
  toggleRowBadge: (pairId: string, badgeId: string) => void;
  removeRowBadgeSelected: (badgeId: string) => void;
  metaDraftOf: (item: ExportedItem) => StockMetaDraft;
  editMeta: (item: ExportedItem, patch: Partial<IconMetadata>) => void;
  acceptMeta: (item: ExportedItem) => void;
  copyMeta: (item: ExportedItem, field: "title" | "description" | "tags") => void;
  renameItem: (id: string, nextUploadName: string | null) => void;
  uploading: boolean;
  removeItems: (ids: string[]) => void;
}

function handleRowKey(e: React.KeyboardEvent, itemId: string, a: StockRowPresentation): void {
  if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    a.selectRow(itemId, "replace");
  }
}

function StockUploadRowView({ item, a, active = false, register }: {
  item: ExportedItem; a: StockRowPresentation; active?: boolean; register: RegisterCheckedRow;
}) {
  const ref = useRowBinding(item.id, register), shown = useRowShown(ref, a.thumb, active);
  const [renameOpen, setRenameOpen] = useState(false);
  return (
    <div ref={ref} role="listitem" data-testid={`stock-row-${item.id}`} tabIndex={-1}
      className="up-row stock-up-row processed"
      onClick={(e) => { if (isRowGestureClick(e)) a.selectRow(item.id, selectIntent(e)); }}
      onKeyDown={(e) => handleRowKey(e, item.id, a)}>
      <input type="checkbox" className="up-check" data-testid={`stock-check-${item.id}`}
        aria-label={`Select ${item.stem}`} onClick={(e) => e.stopPropagation()}
        onChange={() => a.toggleCheck(item.id)} />
      {shown && <RowContent item={item} a={a} onToggleRename={() => setRenameOpen((v) => !v)} />}
      {renameOpen && <ExpandedRowRename item={item} a={a} />}
      {active && <ExpandedRowMeta item={item} a={a} />}
    </div>
  );
}

function RowContent({ item, a, onToggleRename }: { item: ExportedItem; a: StockRowPresentation; onToggleRename: () => void }) {
  return <>
    <LazyPreview size={a.thumb}>
      <StockUploadPreview rootRef={a.rootRef} rootToken={a.rootToken} item={item} thumb={a.thumb} bg={a.bg} />
    </LazyPreview>
    <FileIdentityCell item={item} a={a} />
    <FormatsCell item={item} />
    <MetadataSummaryCell item={item} draft={a.metaDraftOf(item)} />
    <RowActionsCell item={item} a={a} onToggleRename={onToggleRename} />
  </>;
}

function ExpandedRowRename({ item, a }: { item: ExportedItem; a: StockRowPresentation }) {
  const workName = itemWorkName(item);
  const customUpload = item.stem !== workName ? item.stem : null;
  const m = a.metaDraftOf(item).metadata;
  return (
    <div className="up-detail" data-testid={`stock-rename-panel-${item.id}`}>
      <UploadNameField id={item.id} workName={workName} uploadName={customUpload}
        titleText={m.title} descriptionText={m.description}
        onApply={(next) => a.renameItem(item.id, next)} />
    </div>
  );
}

function ExpandedRowMeta({ item, a }: { item: ExportedItem; a: StockRowPresentation }) {
  return (
    <div className="up-detail" data-testid={`stock-detail-${item.id}`}>
      <StockUploadMetaFields
        id={item.id}
        draft={a.metaDraftOf(item)}
        onEdit={(patch) => a.editMeta(item, patch)}
        onAccept={() => a.acceptMeta(item)}
        onCopy={(f) => a.copyMeta(item, f)}
      />
    </div>
  );
}

export default memo(StockUploadRowView);

function removeTitle(item: ExportedItem, uploading: boolean): string {
  if (uploading) return "An upload is running — wait, or cancel it first";
  if (!item.source) return "No pair file for this export under the opened folder — open the folder that holds the sources";
  return "Remove from this list: declines the source item in Generate SVG, so it also leaves SVG to upload (Undo brings it back)";
}

function primaryPathOf(item: ExportedItem): string {
  return item.files.raster?.relPath ?? item.files.svg?.relPath ?? item.files.eps?.relPath ?? item.recordPath;
}

function FileIdentityCell({ item, a }: { item: ExportedItem; a: StockRowPresentation }) {
  const primary = primaryPathOf(item);
  const workName = itemWorkName(item);
  return (
    <div className="svg-file-main">
      <div className="svg-file-name" data-testid={`stock-name-${item.id}`} title={item.stem}>{item.stem}</div>
      <div className="svg-file-sub" data-testid={`stock-work-name-${item.id}`} title={`Working name: ${workName}`}>
        Work name: {workName}
      </div>
      {!isRenamedForUpload(item) && (
        <div className="svg-warning" data-testid={`stock-not-renamed-${item.id}`}
          title="A stock site must get the upload file name, never the working name. Use ✎ Rename for upload (or ✎ File name on this row)">
          ⚠ Not renamed for upload — it will not be uploaded
        </div>
      )}
      <DeletedIconNote item={item} />
      <DamagedFilesNote item={item} />
      <OldFilesNote item={item} />
      <MissingFilesNote item={item} wanted={a.wanted} rowBadges={a.rowBadges} />
      <div className="svg-file-sub" data-testid={`stock-path-${item.id}`} title={primary}>{primary}</div>
      <div className="svg-persist" title={item.recordPath}>export folder → {item.exportDir || "export"}</div>
      <UploadRowBadges pairId={item.id} state={a.rowBadges}
        onToggle={a.toggleRowBadge} onRemoveSelected={a.removeRowBadgeSelected} />
      <DeclinedBadge itemId={item.id} />
    </div>
  );
}

function FormatsCell({ item }: { item: ExportedItem }) {
  const list: string[] = [];
  if (item.files.raster) list.push(item.files.raster.ext.toUpperCase());
  if (item.files.svg) list.push("SVG");
  if (item.files.eps) list.push("EPS");
  list.push("ZIP");
  return (
    <div className="svg-cell" data-testid={`stock-formats-${item.id}`}>
      <small>{list.join(" · ")}</small>
      {item.missingRecorded.length > 0 && (
        <small className="svg-error">{item.missingRecorded.length} recorded file(s) missing</small>
      )}
    </div>
  );
}

function MetadataSummaryCell({ item, draft }: { item: ExportedItem; draft: StockMetaDraft }) {
  return (
    <div className="svg-cell" data-testid={`stock-meta-cell-${item.id}`}>
      <span className={`svg-badge ${draft.state}`}>{draft.state}</span>
      {draft.metadata.tags.length > 0 && <small>{draft.metadata.tags.length} tags</small>}
    </div>
  );
}

function RowActionsCell({ item, a, onToggleRename }: {
  item: ExportedItem; a: StockRowPresentation; onToggleRename: () => void;
}) {
  return (
    <div className="svg-file-actions">
      <button type="button" className="svg-btn tiny" data-testid={`stock-meta-btn-${item.id}`}
        onClick={(e) => { e.stopPropagation(); a.selectRow(item.id, "replace"); }}>
        Metadata
      </button>
      <button type="button" className="svg-btn tiny" data-testid={`stock-rename-btn-${item.id}`}
        title="Edit exported upload file name (stored in export.json only, never in metadata)"
        onClick={(e) => { e.stopPropagation(); onToggleRename(); }}>
        ✎ File name
      </button>
      <button type="button" className="svg-btn tiny" data-testid={`stock-location-${item.id}`}
        title="Copy export folder path"
        onClick={(e) => { e.stopPropagation(); a.openLocation(item.id); }}>
        Location
      </button>
      <button type="button" className="svg-btn tiny danger" data-testid={`stock-remove-${item.id}`}
        disabled={a.uploading || !item.source} title={removeTitle(item, a.uploading)}
        onClick={(e) => { e.stopPropagation(); a.removeItems([item.id]); }}>
        Remove
      </button>
    </div>
  );
}
