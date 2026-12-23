// StockDeclinedResult.tsx — the window at the end of a check of tab "Not
// accepted": what was checked, what was marked, and the small statistic. On the
// page itself, like StockAdobeResult: the Upload tab may be hidden then.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { AdobeEnd, DeclinedCheck } from "../lib/stockupload/adobewebclient";
import type { DeclinedMatch } from "../lib/stockupload/declined";
import type { AdobeProcess } from "./adoberun";
import DeclinedNumbers from "./DeclinedNumbers";
import { ADOBE_STOCK_ID } from "./declinedmarks";
import { checkedWords, declinedEndTitle, images } from "./declinedwords";

/** What was looked at on Adobe, and how much of it the upload history knows. */
function Checked({ check, matched }: { check: DeclinedCheck; matched: DeclinedMatch }) {
  const { found, missing } = matched;
  return (
    <>
      <p>{checkedWords(check)}. <b>{found}</b> found in Upload history and marked.</p>
      {check.unread > 0 && <p>{images(check.unread)} without an answer from Adobe.</p>}
      {missing.length > 0 && (
        <details data-testid="stock-declined-missing">
          <summary>{images(missing.length)} not in Upload history (uploaded another way, or before it was kept)</summary>{missing.join(", ")}
        </details>
      )}
    </>
  );
}

function Outcome({ end, matched }: { end: AdobeEnd; matched: DeclinedMatch | null }) {
  return (
    <>
      {!end.ok && end.code !== "cancelled" && <p role="alert">{end.reason}.</p>}
      {end.check !== undefined && matched !== null && <Checked check={end.check} matched={matched} />}
    </>
  );
}

export default function StockDeclinedResult({ p, onClose }: { p: AdobeProcess; onClose: () => void }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  if (p.end === null) return null;
  return createPortal(
    <div className="svg-backdrop stock-adobe-result-layer" data-testid="stock-declined-result-backdrop" onClick={onClose}>
      <section ref={box} tabIndex={-1} className="svg-modal" role="dialog" aria-modal="true" aria-labelledby="stock-declined-result-title" data-testid="stock-declined-result"
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <header className="svg-modal-head"><h2 id="stock-declined-result-title">{p.end.ok ? "✓" : "!"} {declinedEndTitle(p.end)}</h2></header>
        <div className="svg-modal-body stock-adobe-body"><Outcome end={p.end} matched={p.matched} /><DeclinedNumbers stockId={ADOBE_STOCK_ID} /></div>
        <footer className="svg-modal-foot stock-adobe-foot">
          <button type="button" className="svg-btn primary" data-testid="stock-declined-result-close" onClick={onClose}>Close</button>
        </footer>
      </section>
    </div>, document.body);
}
