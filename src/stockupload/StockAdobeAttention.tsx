// StockAdobeAttention.tsx — a stock's website asks something only the person can answer: the
// sign-in, a human check, a question the app does not know (2026-12-23, docs/current/sor/stock-upload-adobe-web.md).
// A warning over whatever tab is open, with its own sound until it is answered or
// closed, and the time left. The helper brings the stock's window to the front by
// itself; the button does it once more. The answer is never given by the app.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { showAdobeWindow } from "../lib/stockupload/adobewebclient";
import { playWarningSound } from "../ui/completionSound";
import { stopAdobeRun, type AdobeProcess } from "./adoberun";
import { autoClock } from "./autowords";
import { siteOf, yourTurn } from "./runsites";

const SOUND_MS = 30_000;

/** The sound at once and every half minute; draws again every second for the time left. */
function useAlarm(): void {
  const [, again] = useState(0);
  useEffect(() => {
    playWarningSound();
    const sound = setInterval(playWarningSound, SOUND_MS), clock = setInterval(() => again((n) => n + 1), 1000);
    return () => { clearInterval(sound); clearInterval(clock); };
  }, []);
}

interface WarningProps { words: readonly [title: string, what: string]; until: number; p: AdobeProcess; bridgeUrl: string; onClose: () => void }

function Warning({ words: [title, what], until, p: { auto, job }, bridgeUrl, onClose }: WarningProps) {
  useAlarm();
  return (
    <div className="svg-backdrop stock-attention-layer" data-testid="stock-attention-backdrop">
      <section className="svg-modal stock-attention" role="alertdialog" aria-modal="true" aria-labelledby="stock-attention-title" aria-describedby="stock-attention-what"
        data-testid="stock-attention" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <header className="svg-modal-head"><h2 id="stock-attention-title">⚠ {title}</h2></header>
        <div className="svg-modal-body">
          <p id="stock-attention-what">{what}</p>
          <p>It waits <b data-testid="stock-attention-left">{autoClock(until - Date.now()).replace(/^0:/, "")}</b> more. Until you answer, nothing more is sent.</p>
          {auto && <p className="svg-note">Cancel run also turns Auto upload off. When nobody answers, it tries again later.</p>}
          <div className="svg-modal-actions">
            <button type="button" className="svg-btn danger" data-testid="stock-attention-cancel" onClick={() => stopAdobeRun(bridgeUrl)}>Cancel run</button>
            <button type="button" className="svg-btn" data-testid="stock-attention-close" title="No more sound; the bar at the top still says it" onClick={onClose}>Close, no more sound</button>
            <button type="button" className="svg-btn primary" data-testid="stock-attention-show" autoFocus onClick={() => { void showAdobeWindow(bridgeUrl, job); }}>Show the {siteOf(job).short} window</button>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Open while the run waits for the person; every new wait opens it again. */
export default function StockAdobeAttention({ p, bridgeUrl }: { p: AdobeProcess; bridgeUrl: string }) {
  const [closed, setClosed] = useState<number | null>(null);
  const until = p.end === null && !p.cancelling ? p.live?.waitUntil ?? null : null;
  const words = yourTurn(siteOf(p.job), p.live);
  if (until === null || words === null || until === closed) return null;
  return createPortal(<Warning key={until} words={words} until={until} p={p} bridgeUrl={bridgeUrl} onClose={() => setClosed(until)} />, document.body);
}
