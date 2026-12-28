// StockUploadPanel.tsx — the "Upload" (stockUpload) tab: discovers exported
// packages (`export/` + committed `export.json`) and uploads them to stock FTPS.

import { useEffect, type CSSProperties } from "react";
import { useSelectShortcuts } from "../lib/selectshortcuts";
import FileLinksBar from "../library/FileLinksBar";
import { OpenFolderButton } from "../ui/FolderBar";
import StockAutoStrip from "./StockAutoStrip";
import StockUploadBulkBar, { Rf123SubmitButton, ShutterSubmitButton } from "./StockUploadBulkBar";
import StockUploadControls from "./StockUploadControls";
import StockUploadDialogs from "./StockUploadDialogs";
import StockUploadList from "./StockUploadList";
import StockSheet from "./sheet/StockSheet";
import { useLibraryMode } from "../state/librarymode";
import { useRunning } from "../ui/rebuildwatch";
import { useAutoUpload } from "./useAutoUpload";
import { useStockUpload, type StockUploadApi } from "./useStockUpload";
import { useBusyActivity } from "../ui/useBusyActivity";

function useArrowKeys(g: StockUploadApi, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      if (g.visible.length === 0) return;
      e.preventDefault();
      const idx = g.visible.findIndex((r) => r.id === g.activeId);
      const next = e.key === "ArrowDown"
        ? Math.min(g.visible.length - 1, idx + 1)
        : Math.max(0, idx <= 0 ? 0 : idx - 1);
      g.setActive(g.visible[next].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, g]);
}

function thumbCss(px: number): CSSProperties {
  return { ["--svg-thumb" as string]: `${px}px` };
}

export default function StockUploadPanel({ active = true }: { active?: boolean }) {
  const g = useStockUpload(active), database = useLibraryMode() === "database"; // it needs no folder access
  const autoMine = useAutoUpload(g);
  useBusyActivity("stock", g.model.busy);
  const keysEnabled = active && g.model.dialog === null;
  useSelectShortcuts({
    activeId: g.activeId, selectActive: g.checkActive, deselectActive: g.uncheckActive,
    selectVisible: g.selectVisible, deselectAll: g.deselectAll,
  }, keysEnabled);
  useArrowKeys(g, keysEnabled);

  // The upload is the run a reload must never interrupt: bytes are in flight.
  useRunning("stock-upload", g.model.uploading);
  if (!g.supported && !database) {
    return (
      <div className="svg-empty-root" data-testid="stock-upload-unsupported">
        <p>Direct folder reading requires a Chromium-based browser (Chrome or Edge).</p>
        <OpenFolderButton testid="stock-open-folder-unsupported" onClick={g.chooseRoot} />
      </div>
    );
  }
  return <MountedPanel g={g} autoMine={autoMine} active={active} />;
}

function MountedPanel({ g, autoMine, active }: { g: StockUploadApi; autoMine: boolean; active: boolean }) {
  const database = useLibraryMode() === "database";
  return (
    <div className="svg up" data-testid="stock-upload-panel" style={thumbCss(g.model.prefs.thumb)}>
      <StockUploadControls g={g} />
      <DiscoveryWarnings g={g} />
      <FileLinksBar on={active} ids="stock" say={g.say} />
      <StockAutoStrip g={g} mine={autoMine} />
      {g.model.rootName === "" ? (
        <NothingListed g={g} database={database} />
      ) : (
        <>
          <StockUploadBulkBar g={g} />
          <StockUploadList g={g} />
          <StockSheet g={g} active={active} />
        </>
      )}
      <StockUploadDialogs g={g} />
      {g.model.toast && (
        <div className={`svg-toast${g.model.toast.err ? " error" : ""}`} role="status" data-testid="stock-toast">
          {g.model.toast.text}
        </div>
      )}
    </div>
  );
}

/** No list yet: where one comes from, and what works without it. */
function NothingListed({ g, database }: { g: StockUploadApi; database: boolean }) {
  return (
    <div className="svg-empty-root" data-testid="stock-pick-root">
      {database ? <p>On 🗄 Database this list has the finished files kept there. Nothing yet? ↻ Read again asks it once more.</p> : <>
        <p>Choose a workspace root folder to list exported stock packages (`export/` + `export.json`).</p>
        <OpenFolderButton testid="stock-pick-root-btn" onClick={g.chooseRoot} />
      </>}
      <p>Uploaded files already wait at Shutterstock or 123RF? Submitting them needs no folder.</p>
      <p><ShutterSubmitButton g={g} /> <Rf123SubmitButton g={g} /></p>
    </div>
  );
}

function DiscoveryWarnings({ g }: { g: StockUploadApi }) {
  const d = g.model.discovery;
  if (!d) return null;
  return (
    <>
      {d.corruptRecords.length > 0 && (
        <p className="svg-warning" data-testid="stock-warn-corrupt">
          ⚠ <strong>{d.corruptRecords.length} corrupt export.json file(s)</strong> were skipped.
        </p>
      )}
      {d.unreadable.length > 0 && (
        <p className="svg-warning" data-testid="stock-warn-unreadable">
          ⚠ <strong>{d.unreadable.length} unreadable export.json file(s)</strong> could not be opened.
        </p>
      )}
    </>
  );
}
