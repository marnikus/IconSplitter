// StockUploadHistoryFiles.tsx — dense uploaded-file rows: a small picture, the whole one
// while the pointer is on it, a window by click. A row reads its picture when it comes near.

import { useEffect, useState } from "react";
import type { DirHandleLike } from "../lib/fs";
import type { SecondTryFile, StockUploadBatch, StockUploadHistoryFile } from "../lib/stockupload/batchhistory";
import HoverPreview, { HOVER_LARGE, useHoverPreview } from "../ui/HoverPreview";
import LazyPreview, { withRowIndexes } from "../ui/LazyPreview";
import { trackPreviewRead } from "../lib/previewload";
import { DeclinedLabel } from "./DeclinedBadge";
import { loadHistoryPreviewUrl } from "./historypreview";
import { useLibraryMode } from "../state/librarymode";
import { SecondTryLabel } from "./SecondTryBadge";

interface PreviewRef { current: DirHandleLike | null }
/** `.stock-history-thumb`, px. */
const THUMB = { width: 64, height: 36 };

export default function StockUploadHistoryFiles({ batch, rootRef, rootToken, onCopy }: {
  batch: StockUploadBatch; rootRef: PreviewRef; rootToken: number; onCopy: (path: string) => void;
}) {
  const [preview, setPreview] = useState<StockUploadHistoryFile | null>(null);
  const files: Array<StockUploadHistoryFile | SecondTryFile> = [...(batch.secondTry ?? []), ...batch.files]; // what is not there stands first
  return (
    <>
      <div className="stock-history-files" role="list" aria-label="Files uploaded in batch">
        {withRowIndexes(files.map((file, index) => (
          <HistoryFileRow key={`${file.itemId}-${file.fileName}-${index}`} file={file} batch={batch}
            rootRef={rootRef} rootToken={rootToken} onPreview={setPreview} onCopy={onCopy} index={index} />
        )))}
        {files.length === 0 && <p className="svg-empty">No files were successfully uploaded in this batch.</p>}
      </div>
      {preview && <LargePreview batch={batch} file={preview} rootRef={rootRef} rootToken={rootToken} onClose={() => setPreview(null)} />}
    </>
  );
}

function usePreviewUrl(batch: StockUploadBatch, file: StockUploadHistoryFile, rootRef: PreviewRef, rootToken: number): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    let created: string | null = null;
    void trackPreviewRead(loadHistoryPreviewUrl(rootRef.current, batch, file)).then((next) => {
      created = next;
      if (live) setUrl(next);
      else if (next) URL.revokeObjectURL(next);
    });
    return () => { live = false; if (created) URL.revokeObjectURL(created); };
  }, [batch, file, rootToken, rootRef]);
  return url;
}

function HistoryFileRow({ batch, file, rootRef, rootToken, onPreview, onCopy, index }: {
  batch: StockUploadBatch; file: StockUploadHistoryFile | SecondTryFile; rootRef: PreviewRef; rootToken: number;
  onPreview: (file: StockUploadHistoryFile) => void; onCopy: (path: string) => void; index: number;
}) {
  const location = file.fullPath ?? file.relPath ?? file.fileName, database = useLibraryMode() === "database"; // no folder path or Location there (2026-12-30)
  return (
    <div className="stock-history-file" role="listitem" data-testid={`stock-history-file-${batch.id}-${index}`}>
      <LazyPreview size={THUMB.height} width={THUMB.width}>
        <HistoryThumbnail batch={batch} file={file} rootRef={rootRef} rootToken={rootToken} index={index} onPreview={onPreview} />
      </LazyPreview>
      <span className="stock-history-file-name" title={file.fileName}>
        {file.fileName}{file.declined && <DeclinedLabel stockName={batch.stockName} mark={file.declined} />}
        {"why" in file && <SecondTryLabel text="Second attempt" title={`${file.why} (${new Date(file.at).toLocaleString()}). Not counted as uploaded.`} />}
      </span>
      {!database && <><span className="stock-history-file-path" title={location}>{location}</span>
        <button type="button" className="svg-btn tiny" data-testid={`stock-history-location-${batch.id}-${index}`}
          title={location} onClick={() => onCopy(location)}>Location</button></>}
    </div>
  );
}

function HistoryThumbnail({ batch, file, rootRef, rootToken, index, onPreview }: {
  batch: StockUploadBatch; file: StockUploadHistoryFile; rootRef: PreviewRef; rootToken: number; index: number;
  onPreview: (file: StockUploadHistoryFile) => void;
}) {
  const url = usePreviewUrl(batch, file, rootRef, rootToken);
  const hover = useHoverPreview(url !== null, HOVER_LARGE); // the shared quick preview (ui/HoverPreview)
  return (
    <>
      <button type="button" className="stock-history-thumb" aria-label={`Preview ${file.fileName}`}
        data-testid={`stock-history-thumb-${batch.id}-${index}`} onClick={() => onPreview(file)} {...hover.on}>
        {url ? <img src={url} alt="" decoding="async" /> : <span>{file.fileName.split(".").at(-1)?.toUpperCase() ?? "FILE"}</span>}
      </button>
      {hover.at && url && <HoverPreview at={hover.at} src={url} alt={`${file.fileName} preview`} large
        testid={`stock-history-hover-preview-${batch.id}-${index}`} />}
    </>
  );
}

function LargePreview({ batch, file, rootRef, rootToken, onClose }: {
  batch: StockUploadBatch; file: StockUploadHistoryFile; rootRef: PreviewRef; rootToken: number; onClose: () => void;
}) {
  const url = usePreviewUrl(batch, file, rootRef, rootToken);
  return (
    <div className="svg-backdrop stock-history-preview-backdrop" data-testid="stock-history-preview" onClick={onClose}>
      <section className="svg-modal stock-history-preview-modal" role="dialog" aria-modal="true" aria-label={`Preview ${file.fileName}`}
        onClick={(event) => event.stopPropagation()}>
        <header className="svg-modal-head"><h2>{file.fileName}</h2><button type="button" className="svg-btn tiny" data-testid="stock-history-preview-close" onClick={onClose}>Close</button></header>
        <div className="stock-history-large-preview">{url ? <img src={url} alt={file.fileName} style={{ width: "auto", height: "auto" }} /> : <p>Preview unavailable for this file or workspace.</p>}</div>
      </section>
    </div>
  );
}
