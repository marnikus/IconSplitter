// StockAdobeProgress.tsx — the bar of a run on a stock's website (Adobe: submit, or the
// check of tab Not accepted; Shutterstock and 123RF: submit; the first two: the look of ⏱ Auto upload): what it does now, Cancel, and at the end the result, whose
// window (StockAdobeResult, StockDeclinedResult) opens by itself.
// It stays while other tabs are open. After a page reload it finds the run again
// once the Upload tab is opened (the tab mounts on its first visit).
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { processTotals } from "../lib/processprogress";
import { setAppState } from "../state/appstore";
import ProcessProgressBar from "../ui/ProcessProgressBar";
import { useRunning } from "../ui/rebuildwatch";
import { useProcessSlot } from "../ui/useProcessSlot";
import { adobeSlot, dismissAdobeRun, resumeAdobeRun, showAdobeResult, stopAdobeRun, type AdobeProcess } from "./adoberun";
import { adobeBarOf, adobeStatusOf } from "./adobewords";
import { countsBarOf } from "./autowords";
import { creativeBarOf } from "./creativewords";
import { declinedBarOf } from "./declinedwords";
import StockAdobeAttention from "./StockAdobeAttention";
import StockCreativeResult from "./StockCreativeResult";
import StockDeclinedResult from "./StockDeclinedResult";
import StockAdobeResult from "./StockAdobeResult";
import { siteOf } from "./runsites";
import { secondTryWords } from "./secondtrymarks";
import type { StockUploadApi } from "./useStockUpload";

const BARS = { submit: adobeBarOf, declined: declinedBarOf, counts: countsBarOf, shutterstock: adobeBarOf, "shutter-counts": countsBarOf, "123rf": adobeBarOf, "rf123-counts": countsBarOf, creative: creativeBarOf };

/** The window at the end of a run, while it is open. */
function ResultWindow({ p }: { p: AdobeProcess }) {
  const close = () => showAdobeResult(false);
  if (p.end === null || !p.open) return null;
  if (p.job === "creative") return <StockCreativeResult end={p.end} onClose={close} />;
  return p.job === "declined" ? <StockDeclinedResult p={p} onClose={close} /> : <StockAdobeResult end={p.end} site={siteOf(p.job)} again={secondTryWords(p.again, siteOf(p.job).name)} onClose={close} />;
}

export default function StockAdobeProgress({ g }: { g: StockUploadApi }) {
  const p = useProcessSlot(adobeSlot);
  const bridgeUrl = g.model.prefs.bridgeUrl;
  useEffect(() => { resumeAdobeRun(bridgeUrl); }, [bridgeUrl]);
  useRunning("stock-adobe", p !== null && p.end === null);
  if (p === null) return null;
  const bar = BARS[p.job](p);
  const t = processTotals(bar);
  const content = (
    <ProcessProgressBar prefix="stock-adobe" theme="svg" title={bar.title} detail={bar.detail}
      done={t.done} total={t.total} remaining={t.left} percent={t.percent} status={adobeStatusOf(p)} runId={p.runId}
      note={bar.say === null ? undefined : <b className="stock-adobe-say" role="status">{bar.say}</b>}
      leading={<span className="svg-progress-check" aria-hidden="true">◍</span>}
      onCancel={() => stopAdobeRun(bridgeUrl)} cancelDisabled={p.cancelling}
      onReview={() => { setAppState({ tab: "stockUpload" }); showAdobeResult(true); }} onDismiss={dismissAdobeRun} />
  );
  const mount = document.getElementById("stock-upload-progress-mount");
  const twice = p.job === "creative" && g.model.uploading; // the upload's own bar tells the same, with the same Cancel
  return (
    <>
      {!twice && (mount ? createPortal(content, mount) : content)}
      <ResultWindow p={p} />
      <StockAdobeAttention p={p} bridgeUrl={bridgeUrl} />
    </>
  );
}
