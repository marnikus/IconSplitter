// SvgDownloadProgress.tsx — the Generate SVG "Download" bar (2026-12-05), in the
// shared lifecycle (ui/ProcessProgressBar): Cancel while it saves, then the
// summary — files saved, to which folder, what could not be — until its ✕.
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { processTotals } from "../../lib/processprogress";
import ProcessProgressBar from "../../ui/ProcessProgressBar";
import { useProcessSlot } from "../../ui/useProcessSlot";
import { clearDownload, downloadDetail, downloadSlot, downloadTitle } from "./downloadprogress";
import { cancelDownload } from "./rundownload";

export default function SvgDownloadProgress({ owner, onReview }: { owner: object; onReview: () => void }) {
  const p = useProcessSlot(downloadSlot(owner));
  if (p === null) return null;
  const totals = processTotals({ done: p.done, total: p.total });
  return mount(
    <ProcessProgressBar prefix="svg-download" theme="svg" title={downloadTitle(p)} detail={downloadDetail(p)}
      done={totals.done} total={totals.total} remaining={totals.left} percent={p.status === "completed" ? 100 : totals.percent}
      status={p.status} runId={p.id} leading={<span aria-hidden="true">⬇</span>}
      onCancel={() => cancelDownload(owner)} onReview={onReview} onDismiss={() => clearDownload(owner)} />,
  );
}

/** Same portal stack as every other process bar of the tab. */
function mount(content: ReactNode): ReactNode {
  const target = document.getElementById("svg-progress-mount");
  return target === null ? content : createPortal(content, target);
}
