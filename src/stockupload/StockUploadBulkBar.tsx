// StockUploadBulkBar.tsx — pinned-to-top sticky menu: selection, zoom slider,
// multi-target stock checkboxes, same-stem format checkboxes, Apply badges & Upload.

import { BG_PRESETS, backgroundLabel, selectCustom, selectPreset, type PreviewBackground } from "../lib/svgbackground";
import StockPresetsPopup from "./StockPresetsPopup";
import { clampZoom, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, zoomLabel } from "../lib/zoom";
import UploadRowBadgeApply from "../upload/UploadRowBadgeApply";
import type { StockUploadApi } from "./useStockUpload";
import { parseUploadLimit } from "../lib/stockupload/uploadlimit";
import InvertButton from "../ui/InvertButton";
import RandomSelectControl from "../ui/RandomSelectControl";
import GetDataButton from "../ui/GetDataButton";
import SheetToggle from "../ui/sheet/SheetToggle";
import { STOCK_SHEET } from "./sheet/stocksheetstore";
import { stockDataRows } from "./getdatarows";
import { getStockHistory } from "./historystore";

export default function StockUploadBulkBar({ g }: { g: StockUploadApi }) {
  return (
    <div className="svg-bulkbar-pin" data-testid="stock-bulkbar-pin">
      <div className="svg-bulk" data-testid="stock-bulk">
        <SelectionCluster g={g} />
        <ActionCluster g={g} />
      </div>
    </div>
  );
}

function SelectionCluster({ g }: { g: StockUploadApi }) {
  return (
    <div className="svg-bulk-left">
      <input type="checkbox" data-testid="stock-check-all" aria-label="Select all visible exported items"
        checked={g.header === "all"} onChange={(e) => (e.target.checked ? g.selectVisible() : g.uncheckVisible())}
        ref={(el) => { if (el) el.indeterminate = g.header === "some"; }} />
      <span className="svg-selected-copy" data-testid="stock-selected-count">{g.checked.length} selected</span>
      <span className="svg-scope-copy" data-testid="stock-scope">across {g.visible.length} exported</span>
      <span className="svg-divider" aria-hidden="true" />
      <button type="button" className="svg-btn" data-testid="stock-select-visible" onClick={g.selectVisible}>
        Select all visible
      </button>
      <InvertButton prefix="stock" onClick={g.invertVisible} />
      <RandomSelectControl prefix="stock" checkedCount={g.checked.length} totalCount={g.visible.length} onSelect={g.selectRandom} />
      <button type="button" className="svg-btn" data-testid="stock-deselect" onClick={g.deselectAll}>
        Deselect all
      </button>
    </div>
  );
}

function ActionCluster({ g }: { g: StockUploadApi }) {
  return (
    <div className="svg-bulk-right" data-testid="stock-bulk-right">
      <PreviewBgControl bg={g.model.prefs.bg} onBg={(bg) => g.setPrefs({ bg })} />
      <span className="svg-divider" aria-hidden="true" />
      <ZoomControl thumb={g.model.prefs.thumb} onThumb={(thumb) => g.setPrefs({ thumb: clampZoom(thumb) })} />
      <SheetToggle store={STOCK_SHEET} testid="stock-sheet-toggle" title="All rows of this list side by side, small, with the stocks each is on — for a quick check" />
      <span className="svg-divider" aria-hidden="true" />
      <UploadRowBadgeApply state={g.rowBadges} ids={g.checked} onApply={g.applyRowBadgeSelected} />
      <GetDataButton testid="stock" count={g.checked.length} rows={() => selectedData(g)} />
      <span className="svg-divider" aria-hidden="true" />
      <RandomBatchesOption g={g} />
      <StockPresetsPopup g={g} />
      <LimitOption g={g} />
      <span className="svg-divider" aria-hidden="true" />
      <TargetSiteCheckboxes g={g} />
      <UploadButtons g={g} />
    </div>
  );
}

/** The checked items for "Get data": files, and what each stock says (names from the stock presets). */
function selectedData(g: StockUploadApi) {
  const names = new Map(g.presetState.presets.map((p) => [p.id, p.name] as const));
  return stockDataRows(g.items, g.checked, getStockHistory(), names);
}

function PreviewBgControl({ bg, onBg }: { bg: PreviewBackground; onBg: (b: PreviewBackground) => void }) {
  return (
    <div className="svg-bg-presets" role="group" aria-label={`Preview background (${backgroundLabel(bg)})`}>
      {BG_PRESETS.map((p) => (
        <button key={p.id} type="button" className={`svg-bg-swatch${bg.preset === p.id ? " active" : ""}`}
          data-testid={`stock-bg-${p.id}`} title={p.label} style={{ background: p.color }}
          onClick={() => onBg(selectPreset(bg, p.id))} />
      ))}
      <input type="color" aria-label="Custom preview background" value={bg.custom}
        onChange={(e) => onBg(selectCustom(bg, e.target.value))} />
    </div>
  );
}

function ZoomControl({ thumb, onThumb }: { thumb: number; onThumb: (px: number) => void }) {
  return (
    <label className="svg-zoom">
      <span>Zoom</span>
      <input type="range" min={ZOOM_MIN} max={ZOOM_MAX} step={ZOOM_STEP}
        data-testid="stock-upload-zoom" aria-label="Thumbnail zoom" value={thumb}
        onChange={(e) => onThumb(Number(e.target.value))} />
      <span data-testid="stock-zoom-label">{zoomLabel(thumb)}</span>
    </label>
  );
}

export function RandomBatchesOption({ g }: { g: StockUploadApi }) {
  // A limit always draws at random: the box shows that, and cannot be unticked then.
  const forced = g.model.prefs.uploadLimit > 0;
  return (
    <label className="svg-chip" style={{ cursor: "pointer" }}
      title="Every site takes 100 icons per batch: draw each batch at random from what is left, mix the files inside it, and send each under a shuffled number in front of its name (0001-icon-snowflake.jpg) so the site's own name sort cannot put similar icons side by side. Getty web sorts by that name; Shutterstock and Adobe Stock get the same number on a re-upload, so the file is replaced instead of duplicated">
      <input type="checkbox" data-testid="stock-random-batches"
        checked={g.model.prefs.randomBatches || forced} disabled={forced}
        onChange={(e) => g.setPrefs({ randomBatches: e.target.checked })} />
      <span>Random batches</span>
    </label>
  );
}

/**
 * "Limit" (2026-11-05): upload only this many icons this time, drawn at random
 * from the selection, in random batches of 100; the rest stay for a later run.
 * Empty / 0 = no limit.
 */
export function LimitOption({ g }: { g: StockUploadApi }) {
  const limit = g.model.prefs.uploadLimit;
  return (
    <label className="svg-chip" title="Upload only this many icons now, drawn at random from the selection, in random batches of 100 (Random batches is implied). The rest stay selected for a later run. Empty = no limit.">
      <span>Limit</span>
      <input type="number" min={0} step={1} className="svg-input" style={{ width: 72 }} data-testid="stock-upload-limit"
        placeholder="none" value={limit > 0 ? limit : ""}
        onChange={(e) => g.setPrefs({ uploadLimit: parseUploadLimit(e.target.value) })} />
    </label>
  );
}

function TargetSiteCheckboxes({ g }: { g: StockUploadApi }) {
  const checkedSet = new Set(g.presetState.checkedTargets);
  return (
    <div className="svg-toolbar" role="group" aria-label="Target FTP stock websites" style={{ gap: 6 }}>
      {g.presetState.presets.map((pr) => (
        <label key={pr.id} className="svg-chip" style={{ cursor: "pointer" }}
          title={`${pr.host || "unconfigured"}:${pr.port}`}>
          <input type="checkbox" data-testid={`stock-target-check-${pr.id}`}
            checked={checkedSet.has(pr.id)} onChange={() => g.toggleTarget(pr.id)} />
          <span>{pr.name}</span>
        </label>
      ))}
    </div>
  );
}

function RenameSelectedButton({ g }: { g: StockUploadApi }) {
  return (
    <button type="button" className="svg-btn" data-testid="stock-rename-selected"
      disabled={g.checked.length === 0 || g.model.uploading} onClick={g.renameSelected}
      title="Rename exported files of selected packages from Title + Description (keeps ID and working name unchanged)">
      ✎ Rename for upload ({g.checked.length})
    </button>
  );
}

/** 🏭 Factory (2026-12-22): the window with the saved upload chains of each stock. */
function FactoryButton({ g }: { g: StockUploadApi }) {
  return (
    <button type="button" className="svg-btn" data-testid="stock-factory-open" onClick={g.openFactories}
      title="Upload factories: save your chain of uploads for a stock — which icons, which style, how many at random — and repeat it with one button">
      🏭 Factory
    </button>
  );
}

/** ✔ Adobe submit (2026-12-22): the window that sends everything in Adobe Stock's tab New to review. */
function AdobeSubmitButton({ g }: { g: StockUploadApi }) {
  return (
    <button type="button" className="svg-btn" data-testid="stock-adobe-open" onClick={g.openAdobeSubmit}
      title="Adobe Stock, tab New: opens a browser, fills in category and answers, shortens too long titles and submits all files, up to 100 at a time">
      ✔ Adobe submit
    </button>
  );
}

/** ✔ Shutterstock submit (2026-12-23): the window that sends what waits in Shutterstock's tab Not submitted; it needs no open folder. */
export function ShutterSubmitButton({ g }: { g: StockUploadApi }) {
  return (
    <button type="button" className="svg-btn" data-testid="stock-shutter-open" onClick={g.openShutterSubmit}
      title="Shutterstock, tab Not submitted: opens a browser, selects all files, sets the category and submits them">
      ✔ Shutterstock submit
    </button>
  );
}

/** ✔ 123RF submit (2026-12-26): takes the files out of 123RF's FTP folder, then submits its tab Draft in a browser window. */
export function Rf123SubmitButton({ g }: { g: StockUploadApi }) {
  return (
    <button type="button" className="svg-btn" data-testid="stock-rf123-open" onClick={g.openRf123Submit}
      title="123RF, after the FTP upload: opens a browser, takes the files in from FTP, waits for them in tab Draft, selects all and submits them">
      ✔ 123RF submit
    </button>
  );
}

/** ✕ Adobe declined (2026-12-23): why Adobe Stock did not accept files, and how many. */
function AdobeDeclinedButton({ g }: { g: StockUploadApi }) {
  return (
    <button type="button" className="svg-btn" data-testid="stock-declined-open" onClick={g.openDeclined}
      title="Adobe Stock, tab Not accepted: reads why each image was declined, marks it here, and shows how many were uploaded and declined">
      ✕ Adobe declined
    </button>
  );
}

/** What a robot does on the stocks' websites after an upload. */
function WebsiteButtons({ g }: { g: StockUploadApi }) {
  return <><AdobeSubmitButton g={g} /><AdobeDeclinedButton g={g} /><ShutterSubmitButton g={g} /><Rf123SubmitButton g={g} /></>;
}

function UploadButtons({ g }: { g: StockUploadApi }) {
  return (
    <>
      {g.model.uploading && (
        <button type="button" className="svg-btn" data-testid="stock-upload-cancel" onClick={g.cancelUpload}>
          Cancel upload
        </button>
      )}
      <button type="button" className="svg-btn" data-testid="stock-rejected-open" onClick={g.openRejectedUploads}
        title="Paste the files a stock site refused (its failed-files table or a list of names): they lose that stock's badge and leave its upload history">
        Remove unsuccessful uploads
      </button>
      <button type="button" className="svg-btn" data-testid="stock-upload-history-open" onClick={g.openUploadHistory}
        title="Past upload batches per stock: review them and re-select their items">Upload history</button>
      <button type="button" className="svg-btn danger" data-testid="stock-remove-selected"
        disabled={g.checked.length === 0 || g.model.uploading} onClick={() => g.removeItems(g.checked)}
        title="Remove the checked items from this list: declines their sources in Generate SVG, so they also leave SVG to upload (Undo brings them back)">
        🗑 Remove selected
      </button>
      <RenameSelectedButton g={g} />
      <FactoryButton g={g} />
      <WebsiteButtons g={g} />
      <button type="button" className="svg-btn primary" data-testid="stock-upload-start"
        disabled={g.checked.length === 0 || g.model.uploading} onClick={g.startUploadFlow}>
        ⇪ Upload ({g.checked.length})
      </button>
    </>
  );
}
