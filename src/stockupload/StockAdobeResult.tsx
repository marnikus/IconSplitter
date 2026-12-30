// StockAdobeResult.tsx — the window at the end of a submit on Adobe, Shutterstock or 123RF (user, 2026-12-22:
// "say user in popup how many files were able to send for review, how many stay
// in tab New"). It lies on the page itself, not inside the Upload tab, which is
// hidden while another tab is open. The bar's "Review results" opens it again.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { AdobeEnd } from "../lib/stockupload/adobewebclient";
import { resultOf, type ResultReason, type ResultStep, type StepState } from "./adoberesult";
import { ADOBE_SITE, type RunSite } from "./runsites";

const MARKS: Record<StepState, string> = { done: "✓", skipped: "–", failed: "✗", open: "○" };
const WORDS: Record<StepState, string> = { done: "worked", skipped: "not needed", failed: "stopped here", open: "not reached" };
/** The mark alone says these two; the others are spelled out. */
const SILENT = new Set<StepState>(["done", "skipped"]);

function Reasons({ reasons, title }: { reasons: readonly ResultReason[]; title: string }) {
  if (reasons.length === 0) return null;
  return (
    <section data-testid="stock-adobe-result-reasons">
      <h3>{title}</h3>
      <ul className="stock-adobe-why">
        {reasons.map((r) => (
          <li key={r.reason}>
            <b>{r.count}</b> <span>{r.reason}</span>
            {r.names.length > 0 && <details><summary>names</summary>{r.names.join(", ")}</details>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function StepList({ steps }: { steps: readonly ResultStep[] | null }) {
  if (steps === null) return null;
  return (
    <section>
      <h3>Every step</h3>
      <ol className="stock-adobe-checks" data-testid="stock-adobe-result-steps">
        {steps.map((s) => (
          <li key={s.step} data-state={s.state} data-testid={`stock-adobe-step-${s.step}`}>
            <span role="img" aria-label={WORDS[s.state]}>{MARKS[s.state]}</span> {s.text}{!SILENT.has(s.state) && <small> — {WORDS[s.state]}</small>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** `again`: what was marked for a second attempt (secondtrymarks.ts). */
export default function StockAdobeResult({ end, site = ADOBE_SITE, again = null, onClose }: { end: AdobeEnd; site?: RunSite; again?: string | null; onClose: () => void }) {
  const view = resultOf(end, site);
  const box = useRef<HTMLElement>(null);
  useEffect(() => { box.current?.focus(); }, []); // the window, not a button: a key typed elsewhere must not close it
  return createPortal(
    <div className="svg-backdrop stock-adobe-result-layer" data-testid="stock-adobe-result-backdrop" onClick={onClose}>
      <section ref={box} tabIndex={-1} className="svg-modal wide" role="dialog" aria-modal="true" aria-labelledby="stock-adobe-result-title" data-testid="stock-adobe-result"
        data-good={view.good} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <header className="svg-modal-head"><h2 id="stock-adobe-result-title">{view.good ? "✓" : "!"} {view.title}</h2></header>
        <div className="svg-modal-body stock-adobe-body">
          <div className="stock-adobe-numbers">
            {view.numbers.map((n) => <p key={n.key} data-testid={`stock-adobe-result-${n.key}`}><strong>{n.value}</strong> {n.label}</p>)}
          </div>
          {view.hint !== null && <p data-testid="stock-adobe-result-hint">{view.hint}</p>}
          <Reasons reasons={view.reasons} title={end.trial ? "Not ready or not tested" : "Why they stayed"} />
          {again !== null && <p data-testid="stock-adobe-result-second">{again}</p>}
          <StepList steps={view.steps} />
        </div>
        <footer className="svg-modal-foot stock-adobe-foot">
          <button type="button" className="svg-btn primary" data-testid="stock-adobe-result-close" onClick={onClose}>Close</button>
        </footer>
      </section>
    </div>, document.body);
}
