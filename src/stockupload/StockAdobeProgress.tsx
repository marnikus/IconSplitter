// StockAdobeProgress.tsx — the bar of the Adobe Stock run: what it does now,
// Cancel, and at the end the result with every file that stayed on Adobe and why.
// It stays while other tabs are open. After a page reload it finds the run again
// once the Upload tab is opened (the tab mounts on its first visit).
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { processTotals } from "../lib/processprogress";
import type { AdobeLeft } from "../lib/stockupload/adobewebclient";
import { setAppState } from "../state/appstore";
import ProcessProgressBar from "../ui/ProcessProgressBar";
import { useRunning } from "../ui/rebuildwatch";
import { useProcessSlot } from "../ui/useProcessSlot";
import { adobeSlot, dismissAdobeRun, resumeAdobeRun, stopAdobeRun } from "./adoberun";
import { adobeBarOf, adobeStatusOf, files } from "./adobewords";
import type { StockUploadApi } from "./useStockUpload";

/** What must be read in full: the person's turn, or why it stopped; then the files that stayed. */
function BarNote({ say, left }: { say: string | null; left: readonly AdobeLeft[] }) {
  return (
    <>
      {say !== null && <b className="stock-adobe-say" role="status">{say}</b>}
      <LeftFiles left={left} />
    </>
  );
}

/** The files that stayed, each with the reason; open on demand, so the bar stays small. */
function LeftFiles({ left }: { left: readonly AdobeLeft[] }) {
  if (left.length === 0) return null;
  return (
    <details className="stock-adobe-left" data-testid="stock-adobe-left">
      <summary>{files(left.length)} left on Adobe — why</summary>
      <ul>{left.map((f) => <li key={f.id}><b>{f.name || `File ID ${f.id}`}</b> — {f.reason}</li>)}</ul>
    </details>
  );
}

export default function StockAdobeProgress({ g }: { g: StockUploadApi }) {
  const p = useProcessSlot(adobeSlot);
  const bridgeUrl = g.model.prefs.bridgeUrl;
  useEffect(() => { resumeAdobeRun(bridgeUrl); }, [bridgeUrl]);
  useRunning("stock-adobe", p !== null && p.end === null);
  if (p === null) return null;
  const bar = adobeBarOf(p);
  const t = processTotals(bar);
  const content = (
    <ProcessProgressBar prefix="stock-adobe" theme="svg" title={bar.title} detail={bar.detail}
      done={t.done} total={t.total} remaining={t.left} percent={t.percent} status={adobeStatusOf(p)} runId={p.runId}
      note={<BarNote say={bar.say} left={p.end?.stuck ?? []} />}
      leading={<span className="svg-progress-check" aria-hidden="true">◍</span>}
      onCancel={() => stopAdobeRun(bridgeUrl)} cancelDisabled={p.cancelling}
      onReview={() => setAppState({ tab: "stockUpload" })} onDismiss={dismissAdobeRun} />
  );
  const mount = document.getElementById("stock-upload-progress-mount");
  return mount ? createPortal(content, mount) : content;
}
