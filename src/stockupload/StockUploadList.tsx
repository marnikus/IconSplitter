// StockUploadList.tsx — O(1) checked/active projected list of exported packages.

import { cloneElement, useMemo } from "react";
import { useCheckedRows } from "../ui/checkedrows";
import { useRowPresentation } from "../ui/rowpresentation";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import { useWantedFiles, type WantedFiles } from "./wantedfiles";
import StockUploadRowView, { type StockRowPresentation } from "./StockUploadRow";
import type { StockUploadApi } from "./useStockUpload";
import { withRowIndexes } from "../ui/LazyPreview";

export function toRowPresentation(g: StockUploadApi, wanted: readonly WantedFiles[]): StockRowPresentation {
  return {
    thumb: g.model.prefs.thumb,
    bg: g.model.prefs.bg,
    rootToken: g.model.rootToken,
    rootRef: g.rootRef,
    rowBadges: g.rowBadges,
    wanted,
    toggleCheck: g.toggleCheck,
    selectRow: g.selectRow,
    openLocation: g.openLocation,
    toggleRowBadge: g.toggleRowBadge,
    removeRowBadgeSelected: g.removeRowBadgeSelected,
    metaDraftOf: g.metaDraftOf,
    editMeta: g.editMeta,
    acceptMeta: g.acceptMeta,
    copyMeta: g.copyMeta,
    renameItem: g.renameItem,
    uploading: g.model.uploading,
    removeItems: g.removeItems,
    updateFiles: g.updateFiles,
  };
}

function useRenderedRows(g: StockUploadApi) {
  const a = useRowPresentation(toRowPresentation(g, useWantedFiles(g.presetState, g.rowBadges)));
  const register = useCheckedRows(g.checked, g.activeId, true);
  const base = useMemo(() => g.visible.map((item) => (
    <StockUploadRowView key={item.id} item={item} a={a} register={register} />
  )), [g.visible, a, register]);
  return useMemo(() => {
    const at = g.visible.findIndex((item) => item.id === g.activeId);
    if (at < 0) return withRowIndexes(base);
    const copy = base.slice();
    copy[at] = cloneElement(base[at], { active: true });
    return withRowIndexes(copy);
  }, [base, g.visible, g.activeId]);
}

/** Why nothing is listed, in plain words (⚠ Problems only: 2026-12-29; ↻ Changed only: 2026-12-30). */
function emptyText(g: StockUploadApi): string {
  const f = g.model.filter;
  if (g.items.length === 0) return libraryMode() === "database" ? "The database has no finished packages yet." : "No exported items found in `export/` folders with a committed `export.json`.";
  if (f.changedOnly) return libraryMode() === "database" ? "No package whose icon was changed since its files were saved matches — untick ↻ Changed only (or Reset filters) to see the rest."
    : "↻ Changed only finds packages on 🗄 Database only — untick it to see the packages of this folder.";
  return f.problemsOnly ? "No packages with problems match — untick ⚠ Problems only (or Reset filters) to see the rest."
    : "No package matches the filters — Reset filters shows them all again.";
}

export default function StockUploadList({ g }: { g: StockUploadApi }) {
  const rows = useRenderedRows(g);
  return (
    <div className="svg-panel" data-testid="stock-upload-list">
      <ListHeader visibleCount={g.visible.length} />
      <div className="pair-table">
        <ListColumns />
        <div className="svg-rows" role="listbox" aria-label="Exported packages to upload" data-testid="stock-rows">
          {rows}
          {g.visible.length === 0 && (
            <p className="svg-empty" data-testid="stock-empty">{emptyText(g)}</p>
          )}
        </div>
      </div>
      <ListFooter visible={g.visible.length} total={g.items.length} />
    </div>
  );
}

function ListHeader({ visibleCount }: { visibleCount: number }) {
  return (
    <header className="svg-head">
      <div className="svg-title">
        <h1>EXPORTED STOCK PACKAGES</h1>
        <span data-testid="stock-row-count">{visibleCount}</span>
        <span data-testid="stock-list-from">{useLibraryMode() === "database" ? "from the library database" : "strictly `export/` + committed `export.json`"}</span>
      </div>
    </header>
  );
}

function ListColumns() {
  return (
    <div className="up-columns stock-up-columns" aria-hidden="true">
      <span />
      <span>Preview</span>
      <span>{libraryMode() === "database" ? "Item" : "Item / export path"}</span>
      <span>Formats</span>
      <span>Metadata</span>
      <span>Actions</span>
    </div>
  );
}

function ListFooter({ visible, total }: { visible: number; total: number }) {
  return (
    <footer className="svg-list-footer">
      <span data-testid="stock-footer-summary">Showing {visible} of {total} exported items</span>
      <span className="svg-hints">↑↓ active · E/Q check/uncheck · row click selects one &amp; edits metadata</span>
    </footer>
  );
}
